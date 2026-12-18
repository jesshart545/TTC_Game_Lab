import { dashboardTargets } from './dashboard-actions';
import { assignControlAction } from './control-connections';
import { repairWheelSegments, repairWheelStyle } from './wheel-segments';
import { scrubCardState, type CardState } from './question-cards';
import { seedYippeeSoundBoard } from './yippee-sound-board';
import type { ChainStep, GameTool, Project, ProjectEvent } from './project';

/** Repair for cycle buttons whose single-action targets were deleted.
 *
 * A per-press cycle button (action 'sequence', buttonMode 'chain') runs
 * by pointing each step at a single-action button (lib/sequences: a
 * step whose target is missing throws "Choose an existing single-action
 * button for each sequence step", and the dashboard shows that warning).
 * Jewel deleted the single-action buttons when she built the Trivia,
 * Pick Five and Wheel cycles for Yippee Ki Yay (2026-12-17), so the
 * three cycles had no targets and pressing them showed nothing.
 *
 * The deleted buttons cannot be recovered from storage — but each step
 * still carries the evidence of what it pointed at: its label. The
 * dashboard editor mints step labels as "<tool> · <action>" and Jewel's
 * build edits mint them as "<operation>: <button label>", so the
 * intended action can be derived from the label plus the project's
 * tools, and the button recreated as a hidden sequenceOnly control
 * (the same shape the editor mints for a new step). The step is then
 * re-pointed at the recreated button.
 *
 * Fail-closed: a step resolves only on an unambiguous match. A step
 * whose label names no tool, or names more than one, or whose
 * operation has no action for that tool type, is left dangling and
 * reported in `unrepaired` — never wired to a guessed button.
 *
 * The live server resolves a posted controlId against the SAVED
 * project, so an in-memory fallback in the sequence engine would fix
 * staging while the published dashboard still failed. The repair
 * therefore rewrites the project document itself; the builder page
 * applies it on load and saves it back once (the same heal pattern as
 * the deck-orphan and prize-wheel repairs), so the next publish
 * carries the restored buttons.
 *
 * Re-test after PR #286 (2026-12-17): the repair did NOT take effect
 * in the live game — Trivia and Pick Five still showed nothing and
 * the publishing check still said "Choose an existing single-action
 * button for each sequence step". Two causes. First, the repair
 * resolved the tool ONLY from step labels, and Yippee has both a
 * question-card "Trivia" and a "Trivia Board" tool, so "Trivia" was
 * ambiguous and every Trivia step was left unrepaired — while the
 * sequences themselves carry the direct pointer (sequence.toolIds)
 * that build edits set when they created the sequence, which the
 * repair never read. Second, the heal ran only in the builder page
 * (load + its save funnel): any other writer — the API route, a
 * server-side save, a stale bundle — wrote the un-healed document
 * straight to Neon, and the published snapshot was never healed at
 * all. `healProjectDocument` below is the one heal every writer
 * must call: it repairs the document AND its publishedSnapshot, and
 * it is wired into POST /api/projects, the project load/save
 * helpers, and the builder page. */

export type SequenceRepairRecord = { controlId: string; stepId: string; action: string };
export type SequenceUnrepairedStep = { controlId: string; stepId: string; label: string };
export type SequenceRepairResult = { project: Project; repaired: SequenceRepairRecord[]; unrepaired: SequenceUnrepairedStep[] };

/** Yippee Ki Yay — the first complete game built through the site
 *  (project-1794933069810). Mirrors YIPPEE_KI_YAY_PROJECT_ID in
 *  lib/project.ts; the Background-only seed below is gated on this
 *  project only, never seeded site-wide (no auto-wiring). */
const YIPPEE_PROJECT_ID = 'project-1794933069810';

const norm = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const HIDE_OPS = new Set(['hide', 'stop', 'clear', 'remove']);
const OP_WORDS = ['reveal', 'hide', 'clear', 'stop', 'remove', 'reset', 'toggle', 'show', 'draw', 'play', 'spin', 'roll', 'drop', 'flip', 'start'];

type ParsedLabel =
  | { format: 'editor'; targetName: string; actionLabel: string }
  | { format: 'build'; operation: string; buttonLabel: string }
  | { format: 'plain'; text: string };

function parseStepLabel(label: string): ParsedLabel {
  // Build-edit labels first: "show: Question Card: Trivia" also
  // contains ' · ' only when the button label itself does, so the
  // operation prefix must win over the editor split.
  const build = label.match(/^(show|play|hide|stop|reveal|clear|draw|spin|roll|drop|flip|start|reset|toggle)\s*:\s*(.+)$/i);
  if (build) return { format: 'build', operation: build[1].toLowerCase(), buttonLabel: build[2].trim() };
  const editor = label.split(' · ');
  if (editor.length >= 2) return { format: 'editor', targetName: editor[0].trim(), actionLabel: editor.slice(1).join(' · ').trim() };
  return { format: 'plain', text: label.trim() };
}

function operationFromText(text: string): string | null {
  const words = new Set(norm(text).split(' ').filter(Boolean));
  for (const op of OP_WORDS) if (words.has(op)) return op;
  if (/question card button/.test(norm(text))) return 'toggle';
  if (/draw random/.test(norm(text))) return 'show';
  return null;
}

/** The one tool (or asset, or scene) a piece of text names, or null
 *  when it names none or more than one. A tool matches when its name
 *  is the text, is contained in it, or contains it — "Question Card:
 *  Trivia" names the tool called "Trivia", and "Trivia" names it too.
 *  When several tools match, the match is disambiguated by the
 *  locked press pattern: a question card is the 3-step tool and a
 *  random picker the 2-step tool, so "Trivia" in a 3-step sequence is
 *  the question-card "Trivia", not the "Trivia Board" (Yippee has
 *  both, and the ambiguity left every Trivia step unrepaired after
 *  PR #286). Without a step count to disambiguate, an ambiguous
 *  name still returns null — never a guess. */
function findNamedTool(working: Project, text: string, stepCount?: number): GameTool | null {
  const n = norm(text);
  if (!n) return null;
  const enabled = (working.gameTools || []).filter(t => t.enabled);
  let matches = enabled.filter(t => norm(t.name) === n);
  if (matches.length !== 1) matches = enabled.filter(t => n.includes(norm(t.name)) || norm(t.name).includes(n));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1 && stepCount !== undefined) {
    // A 3-step cycle belongs to a question card (or a wheel); a
    // 2-step cycle belongs to a random picker. That is the locked
    // shape of the Trivia / Pick Five / Wheel cycles, not a guess.
    const byPattern = matches.filter(t =>
      (stepCount === 3 && (t.type === 'question-card' || t.type === 'wheel')) ||
      (stepCount === 2 && t.type === 'random-picker'));
    if (byPattern.length === 1) return byPattern[0];
  }
  return null;
}

/** The tool a sequence step belongs to. Build edits set
 *  sequence.toolIds to the tool the sequence drives (lib/build-edits),
 *  and that direct pointer wins over any name match — it is the
 *  tool the sequence was built for, not a label to interpret. When
 *  exactly one toolId points at an enabled tool, that tool is the
 *  answer even if the name is ambiguous (Yippee's "Trivia" card vs
 *  "Trivia Board"). Name matching is only the fallback. */
function resolveStepTool(working: Project, sequence: ProjectEvent, stepCount?: number): GameTool | null {
  const ids = (sequence.toolIds || []).filter(Boolean);
  if (ids.length === 1) {
    const direct = (working.gameTools || []).find(t => t.id === ids[0] && t.enabled);
    if (direct) return direct;
  }
  return findNamedTool(working, sequence.label || '', stepCount);
}

function hideForPrimary(working: Project, primaryAction: string): string | null {
  const primary = (working.controls || []).find(c => c.action === primaryAction);
  return primary ? `result.hide.${primary.id}` : null;
}

/** The action value for an operation on a tool, mirroring the actions
 *  the dashboard offers for that tool type (lib/dashboard-actions)
 *  and the step wiring Jewel's build edits use (lib/build-edits).
 *  A hide on a generic tool hangs off its primary button, so it
 *  returns null until that button exists — the repair runs hide steps
 *  in a second pass, after the show/spin steps recreated it. */
function actionForOperation(working: Project, tool: GameTool, operation: string): string | null {
  const id = tool.id, op = operation.toLowerCase();
  switch (tool.type) {
    case 'question-card':
      if (op === 'reveal') return `cards.reveal.${id}`;
      if (HIDE_OPS.has(op)) return `cards.clear.${id}`;
      if (op === 'toggle') return `cards.toggle.${id}`;
      return `cards.show.${id}`;
    case 'random-picker':
      // One toggle button draws on first press and removes on the
      // next — a draw step and a hide step for the same picker share
      // it, exactly as the editor reuses a button by action.
      return `cards.toggle.${id}`;
    case 'blank-card':
      if (HIDE_OPS.has(op)) return `cards.clear.${id}`;
      return `cards.blank.${id}`;
    case 'countdown':
      if (op === 'show') return `timer.show.${id}`;
      if (op === 'reset') return `timer.reset.${id}`;
      if (HIDE_OPS.has(op)) return `timer.hide.${id}`;
      return `timer.toggle.${id}`;
    case 'coin-toss':
      if (HIDE_OPS.has(op)) return hideForPrimary(working, `tool.${id}`);
      return `coin.cycle.${id}`;
    case 'bank':
      return `bank.toggle.${id}`;
    case 'sound-board':
    case 'dj-deck':
      return `audio.toggle.${id}`;
    case 'scoreboard':
    case 'game-tool-list':
      return `cards.toggle.${id}`;
    default:
      // Wheel, dice, plinko, trivia-list and every other tool: the
      // tool's own action shows it (a wheel shows and spins to its
      // landing as part of appearing — there is no show-without-spin
      // action for a wheel anywhere in the codebase) and a hide step
      // hangs off that primary button.
      if (HIDE_OPS.has(op)) return hideForPrimary(working, `tool.${id}`);
      return `tool.${id}`;
  }
}

type ResolvedStep = { action: string; detail: string };

/** The standard press pattern for a tool type, by step position —
 *  the locked shape of the Trivia / Pick Five / Wheel cycles
 *  (Jessica, 2026-12-17): a question card is 3 steps (draw, reveal,
 *  hide), a random picker is 2 steps (draw, hide — one shared toggle),
 *  a wheel is 3 steps (show, spin, hide). Used only when a step's
 *  label carries no operation of its own, so a vague step still
 *  repairs to the action its position means. A hide step hangs off
 *  the primary button, so it returns null until that button exists —
 *  the repair runs hide steps in a second pass, after the show/spin
 *  steps recreated it. */
function standardPatternAction(working: Project, tool: GameTool, index: number, count: number): string | null {
  if (tool.type === 'question-card' && count === 3) {
    return [`cards.show.${tool.id}`, `cards.reveal.${tool.id}`, `cards.clear.${tool.id}`][index] ?? null;
  }
  if (tool.type === 'random-picker' && count === 2) return `cards.toggle.${tool.id}`;
  if (tool.type === 'wheel' && count === 3) {
    if (index < 2) return `tool.${tool.id}`;
    return hideForPrimary(working, `tool.${tool.id}`);
  }
  return null;
}

/** Whether a step is the hide step of its sequence's standard
 *  pattern (the last step of a question-card 3-step, random-picker
 *  2-step, or wheel 3-step cycle). Used when the step's label
 *  carries no hide word of its own, so a vague last step still
 *  repairs in the second pass, after its primary button exists. */
function isStandardHideStep(working: Project, sequence: ProjectEvent, index: number, count: number): boolean {
  const tool = resolveStepTool(working, sequence, count);
  if (!tool) return false;
  if (tool.type === 'question-card' && count === 3) return index === 2;
  if (tool.type === 'random-picker' && count === 2) return index === 1;
  if (tool.type === 'wheel' && count === 3) return index === 2;
  return false;
}

/** The single-action button a dangling step pointed at, derived from
 *  the step's surviving label. Returns null when the label does not
 *  identify exactly one action. When stepIndex/stepCount are given
 *  and the label carries no operation, the action is inferred from
 *  the step's position in the tool's standard press pattern. */
export function resolveStepAction(working: Project, sequence: ProjectEvent, step: ChainStep, stepIndex?: number, stepCount?: number): ResolvedStep | null {
  const parsed = parseStepLabel(step.label || '');
  const targets = dashboardTargets(working, sequence.id);
  const findTarget = (name: string) => {
    const exact = targets.find(t => t.name === name);
    if (exact) return exact;
    const n = norm(name);
    const matches = targets.filter(t => norm(t.name) === n || n.includes(norm(t.name)) || norm(t.name).includes(n));
    return matches.length === 1 ? matches[0] : undefined;
  };
  // A step built by the dashboard editor names its target and the
  // action label exactly as the dashboard lists them.
  if (parsed.format === 'editor') {
    const target = findTarget(parsed.targetName);
    if (target) {
      const chosen = target.actions.find(a => a.label === parsed.actionLabel)
        || target.actions.find(a => norm(a.label) === norm(parsed.actionLabel));
      if (chosen) return { action: chosen.value, detail: chosen.help };
      const op = operationFromText(parsed.actionLabel);
      if (op) {
        const tool = (working.gameTools || []).find(t => `tool:${t.id}` === target.id);
        if (tool) {
          const action = actionForOperation(working, tool, op);
          if (action) return { action, detail: '' };
        }
      }
    }
  }
  // A step built by Jewel's build edits names its operation and the
  // deleted button's label; the tool is the one named in that label.
  // A cardAction pins the card operation when the label is vague.
  const labelText = parsed.format === 'build' ? parsed.buttonLabel : parsed.format === 'plain' ? parsed.text : step.label;
  const tool = findNamedTool(working, labelText, stepCount)
    || (parsed.format === 'editor' ? findNamedTool(working, parsed.targetName, stepCount) : null)
    || resolveStepTool(working, sequence, stepCount);
  if (tool) {
    if (step.cardAction === 'reveal') return { action: `cards.reveal.${tool.id}`, detail: '' };
    if (step.cardAction === 'clear') return { action: `cards.clear.${tool.id}`, detail: '' };
    const op = parsed.format === 'build' ? parsed.operation : operationFromText(labelText);
    if (op) {
      const action = actionForOperation(working, tool, op);
      if (action) return { action, detail: '' };
    }
  }
  // A step whose label names the tool but carries no operation still
  // means the action its position in the standard pattern means —
  // the locked Trivia / Pick Five / Wheel shape, not a guess. Only
  // when the step count matches the pattern exactly.
  if (stepIndex !== undefined && stepCount !== undefined) {
    const sequenceTool = resolveStepTool(working, sequence, stepCount);
    if (sequenceTool) {
      const action = standardPatternAction(working, sequenceTool, stepIndex, stepCount);
      if (action) return { action, detail: '' };
    }
  }
  return null;
}

function isHideStep(working: Project, sequence: ProjectEvent, step: ChainStep, index: number, count: number): boolean {
  if (step.cardAction === 'clear') return true;
  const parsed = parseStepLabel(step.label || '');
  if (parsed.format === 'build') return HIDE_OPS.has(parsed.operation);
  if (parsed.format === 'editor') return /^(stop|hide|remove|clear)\b/i.test(parsed.actionLabel) || /\b(remove|hide|clear)\b/i.test(parsed.actionLabel);
  if (HIDE_OPS.has(operationFromText(step.label || '') || '')) return true;
  // A vague step in the standard pattern hides at the last position.
  return isStandardHideStep(working, sequence, index, count);
}

/** The label the recreated button carries: the editor's "<tool> ·
 *  <action>" label as-is, or a build-edit label with its operation
 *  prefix stripped ("show: Question Card: Trivia" was the button
 *  "Question Card: Trivia"). */
function buttonLabelForStep(step: ChainStep): string {
  const parsed = parseStepLabel(step.label || '');
  return parsed.format === 'build' ? parsed.buttonLabel : step.label;
}

function stepTargetMissing(working: Project, sequence: ProjectEvent, step: ChainStep): boolean {
  if (step.kind !== 'control') return true;
  const target = (working.controls || []).find(c => c.id === step.refId);
  return !target || target.id === sequence.id || target.action === 'sequence' || target.buttonMode === 'chain';
}

export function repairSequenceTargets(project: Project): SequenceRepairResult {
  const sequences = (project.controls || []).filter(c => c.action === 'sequence' && Array.isArray(c.chain) && c.chain.length);
  if (!sequences.length) return { project, repaired: [], unrepaired: [] };
  // Work on copies: a sequence's steps are re-pointed in place, and
  // the original document must stay untouched so the caller can tell
  // (by reference) whether anything changed.
  let working: Project = { ...project, controls: [...(project.controls || [])] };
  const repaired: SequenceRepairRecord[] = [], unrepaired: SequenceUnrepairedStep[] = [];
  const cloned = new Set<string>();
  const cloneSequence = (sequence: ProjectEvent): ProjectEvent => {
    if (cloned.has(sequence.id)) return working.controls.find(c => c.id === sequence.id)!;
    const copy: ProjectEvent = { ...sequence, chain: (sequence.chain || []).map(s => ({ ...s })) };
    working = { ...working, controls: working.controls.map(c => c.id === sequence.id ? copy : c) };
    cloned.add(sequence.id);
    return copy;
  };
  // Two passes: hide steps hang off the primary button (a wheel's
  // "Stop / hide" is result.hide.<spin button>), so show/spin steps
  // go first and recreate the primary the hide then points at.
  for (const pass of [1, 2]) {
    for (const sequence of sequences) {
      const chain = sequence.chain || [];
      for (let index = 0; index < chain.length; index++) {
        const step = chain[index];
        if (isHideStep(working, sequence, step, index, chain.length) !== (pass === 2)) continue;
        if (!stepTargetMissing(working, sequence, step)) continue;
        const live = cloneSequence(sequence);
        const liveStep = (live.chain || []).find(s => s.id === step.id)!;
        const resolved = resolveStepAction(working, live, liveStep, index, chain.length);
        if (!resolved) {
          if (pass === 2) unrepaired.push({ controlId: sequence.id, stepId: step.id, label: step.label });
          continue;
        }
        // Reuse a button that already does this action (a visible
        // button, or one another step already recreated) — the editor
        // reuses by action too, so a draw step and a hide step for a
        // random picker share the one toggle button.
        let button = (working.controls || []).find(c => c.action === resolved.action);
        if (!button) {
          button = {
            ...assignControlAction(working, { id: crypto.randomUUID(), label: buttonLabelForStep(liveStep), action: '', detail: '', sequenceOnly: true }, resolved.action),
            ...(resolved.detail ? { detail: resolved.detail } : {}),
            // A hide button names no tool of its own, so the generic
            // assignment leaves it "Unassigned" — it hides the primary
            // button's result, which is what its detail should say.
            ...(resolved.action.startsWith('result.hide.') && !resolved.detail ? { detail: 'Stop this item and remove its result from the overlay.' } : {}),
          };
          working = { ...working, controls: [...working.controls, button] };
        }
        liveStep.refId = button.id;
        liveStep.kind = 'control';
        repaired.push({ controlId: sequence.id, stepId: step.id, action: resolved.action });
      }
    }
  }
  // A step the first pass could not resolve (its primary was missing
  // then) gets its second-pass verdict above; a non-hide step that is
  // still dangling after both passes is unrepaired too.
  for (const sequence of sequences) {
    for (const step of (sequence.chain || [])) {
      if (stepTargetMissing(working, sequence, step) && !repaired.some(r => r.stepId === step.id) && !unrepaired.some(u => u.stepId === step.id)) {
        unrepaired.push({ controlId: sequence.id, stepId: step.id, label: step.label });
      }
    }
  }
  if (!repaired.length) return { project, repaired, unrepaired };
  return { project: working, repaired, unrepaired };
}

/** A cycle sequence must run one step per press (Jessica,
 *  2026-12-17): a question card is draw/reveal/hide, a random
 *  picker is draw/hide, a wheel is show/spin/hide — one press, one
 *  step, wrapping after the last. A cycle left at sequenceMode
 *  "all" (the build-edit default when no mode is given) runs every
 *  step on ONE press: the wheel shows, spins, and hides in the same
 *  instant — a flash, then black — and a question card draws,
 *  reveals, and clears before the host sees it, so it looks like
 *  nothing drew at all. That is the flash-then-black the staging
 *  test caught after PR #287.
 *
 *  A sequence is a cycle when every step belongs to ONE tool and
 *  the step count matches that tool's locked press pattern
 *  (question-card 3, random-picker 2, wheel 3). Anything else — a
 *  multi-tool opening like Game Start, which is "all" by design —
 *  passes through untouched, and Game Start is skipped by name as
 *  well. Idempotent: a cycle already per-press comes back as the
 *  same reference. */
function repairCycleSequenceModes(project: Project): Project {
  const sequences = (project.controls || []).filter(c => c.action === 'sequence' && Array.isArray(c.chain) && c.chain.length);
  if (!sequences.length) return project;
  let working: Project | null = null;
  for (const sequence of sequences) {
    if (sequence.sequenceMode === 'per-press') continue;
    if (typeof sequence.label === 'string' && sequence.label.trim().toLowerCase() === 'game start') continue;
    const chain = sequence.chain || [];
    const tool = resolveStepTool(project, sequence, chain.length);
    if (!tool) continue;
    const isCycle =
      (tool.type === 'question-card' && chain.length === 3) ||
      (tool.type === 'random-picker' && chain.length === 2) ||
      (tool.type === 'wheel' && chain.length === 3);
    if (!isCycle) continue;
    if (!working) working = { ...project, controls: [...(project.controls || [])] };
    working = {
      ...working,
      controls: working.controls.map(c => c.id === sequence.id
        ? { ...c, sequenceMode: 'per-press' as const, detail: 'Each press runs the next action; repeats after the last.' }
        : c),
    };
  }
  return working || project;
}

/** The "Background only" button for Yippee Ki Yay, as project data.
 *
 * There is no button editor in the project UI — Jewel is the only
 * editor, and she failed on every attempt to add it (in-app Jewel
 * has been down since 2026-12-17 ~03:04 CST). The button therefore
 * has to be seeded by code, the way the Game Start one-press repair
 * seeds its button (lib/project.ts repairGameStartOnePress).
 *
 * The runtime already handles both actions (components/
 * RuntimeActionLayers.tsx fire(): 'overlay.background-only' shows
 * only the background, 'overlay.background-only.restore' brings
 * everything back), and the dashboard already lists the target
 * (lib/dashboard-actions.ts "Overlay background"). So the seed is
 * two hidden single-action buttons plus the visible per-press
 * 2-step sequence Jessica locked ("Show only the background" then
 * "Bring everything back"). Gated on the Yippee project only — any
 * other project is left untouched, because nothing appears on a
 * dashboard or overlay until the user puts it there from the
 * Library. Idempotent: existing buttons are reused by action, and
 * a sequence named "Background only" is never duplicated. */
function seedBackgroundOnly(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = [...(project.controls || [])];
  const ensureButton = (action: string, label: string, detail: string): ProjectEvent => {
    const existing = controls.find(c => c.action === action);
    if (existing) return existing;
    const button: ProjectEvent = {
      ...assignControlAction(project, { id: crypto.randomUUID(), label, action: '', detail: '', sequenceOnly: true }, action),
      detail,
    };
    controls.push(button);
    return button;
  };
  const show = ensureButton('overlay.background-only', 'Show only the background', 'Hide every result and show only the background.');
  const restore = ensureButton('overlay.background-only.restore', 'Bring everything back', 'Bring back everything that was showing.');
  const hasSequence = controls.some(c => c.action === 'sequence' && (c.label === 'Background only' || (c.chain || []).some(s => s.refId === show.id && s.kind === 'control')));
  if (!hasSequence) {
    controls.push({
      id: crypto.randomUUID(),
      label: 'Background only',
      action: 'sequence',
      detail: 'Press once to show only the background; press again to bring everything back.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      chain: [
        { id: crypto.randomUUID(), kind: 'control', refId: show.id, label: 'Show only the background', timing: { mode: 'immediate' } },
        { id: crypto.randomUUID(), kind: 'control', refId: restore.id, label: 'Bring everything back', timing: { mode: 'immediate' } },
      ],
    });
  }
  if (controls.length === (project.controls || []).length) return project;
  return { ...project, controls };
}

/** Scrub any blank-card state from a project document's saved
 *  card preview states (Jessica, 2026-12-17 19:30 CST: a blank
 *  card must NEVER be visible on the overlay). A preview state
 *  with no visible content (cleared, or no question and no blank
 *  text) must never carry the sticky frameDrawn flag — a fresh
 *  audience load opens on exactly the state the snapshot holds,
 *  and a sticky frameDrawn there rendered the full frame image
 *  with an empty black center before any button was ever pressed.
 *  Scores, immunities, used history and showing states pass
 *  through untouched. Returns the same project reference when
 *  nothing changes. */
function scrubBlankCardStates(project: Project): Project {
  const states = project.cardPreviewStates;
  if (!states || typeof states !== 'object') return project;
  let changed = false;
  const next: Record<string, CardState> = {};
  for (const [toolId, state] of Object.entries(states)) {
    if (!state || typeof state !== 'object') { next[toolId] = state; continue; }
    const tool = (project.gameTools || []).find(t => t.id === toolId);
    let scrubbed: CardState;
    if (tool) {
      scrubbed = scrubCardState(project, tool, state);
    } else if (state.frameDrawn === true) {
      // An orphaned state (no tool left) can never render, but it
      // still must not carry a frame to show.
      const copy = { ...state };
      delete copy.frameDrawn;
      scrubbed = copy;
    } else {
      scrubbed = state;
    }
    if (scrubbed !== state) changed = true;
    next[toolId] = scrubbed;
  }
  if (!changed) return project;
  return { ...project, cardPreviewStates: next };
}

/** Heal one project document AND its published snapshot, in place
 *  order: sequence repair, wheel segment canonicalization, the
 *  Yippee Background-only seed, the Yippee sound-board seed. This is
 *  the ONE heal every writer must call — POST /api/projects (the
 *  choke point for Jewel, the AI, clones and stale bundles), the
 *  project load/save helpers, and the builder page — because the
 *  live server resolves a posted controlId against the SAVED project
 *  and the published overlay renders the publishedSnapshot: a repair
 *  that lives only in the builder's in-memory project never reaches
 *  the live game (the PR #286 failure, 2026-12-17). Idempotent: when
 *  nothing changes it returns the same reference, so callers can
 *  tell (by reference) whether a save-back is needed. */
export function healProjectDocument(project: Project): Project {
  let healed = project;
  const { project: repaired } = repairSequenceTargets(healed);
  healed = repaired;
  healed = repairCycleSequenceModes(healed);
  healed = repairWheelSegments(healed);
  healed = repairWheelStyle(healed);
  healed = scrubBlankCardStates(healed);
  healed = seedBackgroundOnly(healed);
  healed = seedYippeeSoundBoard(healed);
  if (healed.publishedSnapshot && typeof healed.publishedSnapshot === 'object') {
    const snapshot = healed.publishedSnapshot as Project;
    let healedSnapshot = snapshot;
    const { project: repairedSnapshot } = repairSequenceTargets(healedSnapshot);
    healedSnapshot = repairedSnapshot;
    healedSnapshot = repairCycleSequenceModes(healedSnapshot);
    healedSnapshot = repairWheelSegments(healedSnapshot);
    healedSnapshot = repairWheelStyle(healedSnapshot);
    healedSnapshot = scrubBlankCardStates(healedSnapshot);
    healedSnapshot = seedBackgroundOnly(healedSnapshot);
    healedSnapshot = seedYippeeSoundBoard(healedSnapshot);
    if (healedSnapshot !== snapshot) healed = { ...healed, publishedSnapshot: healedSnapshot };
  }
  return healed;
}
