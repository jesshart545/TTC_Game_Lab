import { dashboardTargets } from './dashboard-actions';
import { singleTimerTool } from './timer-controls';
import { assignControlAction } from './control-connections';
import { repairWheelSegments, repairWheelStyle } from './wheel-segments';
import { scrubCardState, questionCardFrameKey, withQuestionCardFrameIfMissing, type CardState } from './question-cards';
import { pickerCards } from './card-lists';
import { seedYippeeSoundBoard } from './yippee-sound-board';
import { seedYippeeScoreboard } from './yippee-scoreboard';
import { seedYippeeDropButton } from './yippee-drop-button';
import { seedYippeeBackground } from './yippee-background';
import { YIPPEE_MOVIE_TITLES, YIPPEE_TV_THEME_SONGS, YIPPEE_NAME_THAT_ARTIST_SONGS } from './yippee-clip-lists';
import { assetIsReferenced } from './published-assets';
import { defaultYoutubeClipCard, safeYoutubeClipCard, YOUTUBE_CLIP_CARD_ID, YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION, type YouTubeClipCard, type YouTubePlacement } from './youtube';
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
    // A trivia-list is a question POOL, never a cycle target: a
    // sequence whose toolIds point at the pool (a stale build-edit
    // pointer) must fall through to the question card that draws
    // from it, or every step stays dangling.
    if (direct && direct.type !== 'trivia-list') return direct;
  }
  // The locked Trivia shape (Jessica, 2026-12-17): a 3-step
  // sequence called "Trivia" belongs to the Trivia question card —
  // the card named "Trivia", else the card drawing from a
  // trivia-list pool. That is the sequence's tool by definition,
  // not a guess from a vague label.
  if (norm(sequence.label || '') === 'trivia' && stepCount === 3) {
    const named = (working.gameTools || []).find(t => t.enabled && t.type === 'question-card' && norm(t.name) === 'trivia');
    if (named) return named;
    const pooled = (working.gameTools || []).find(t => t.enabled && t.type === 'question-card' && (working.gameTools || []).some(p => p.enabled && p.type === 'trivia-list' && p.id === (t.config || {}).poolId));
    if (pooled) return pooled;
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

/** The game-tool id an action names, or null when the action names
 *  no tool (overlay, asset, YouTube, or a hide hanging off a button
 *  that names no tool of its own). A result.hide hangs off its
 *  primary button, so the tool is the primary's tool. */
function toolIdFromAction(working: Project, action: string, depth = 0): string | null {
  if (!action || depth > 2) return null;
  if (action.startsWith('result.hide.')) {
    const primary = (working.controls || []).find(c => c.id === action.slice('result.hide.'.length));
    return primary ? toolIdFromAction(working, primary.action, depth + 1) : null;
  }
  const parts = action.split('.');
  if (parts[0] === 'tool' && parts.length === 2) return parts[1];
  if ((parts[0] === 'timer' || parts[0] === 'cards' || parts[0] === 'bank' || parts[0] === 'audio' || parts[0] === 'coin') && parts.length >= 3) return parts[2];
  return null;
}

function stepTargetMissing(working: Project, sequence: ProjectEvent, step: ChainStep): boolean {
  if (step.kind !== 'control') return true;
  const target = (working.controls || []).find(c => c.id === step.refId);
  if (!target || target.id === sequence.id || target.action === 'sequence' || target.buttonMode === 'chain') return true;
  // A step pointing at a different tool than the sequence's own
  // tool is never valid — a card-cycle step pointing at a countdown
  // tool plays the timer instead of calling the card, and the timer
  // only ever plays from the Start/Pause Timer button (Jessica,
  // 2026-12-21). Treat it as missing so the repair re-points it at
  // the sequence's tool. A sequence whose tool cannot be resolved,
  // or a target naming no tool (overlay, asset, YouTube), is left
  // alone — never a guess.
  const sequenceTool = resolveStepTool(working, sequence, (sequence.chain || []).length);
  if (!sequenceTool) return false;
  const targetToolId = toolIdFromAction(working, target.action);
  if (!targetToolId) return false;
  return targetToolId !== sequenceTool.id;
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
    if (typeof sequence.label === 'string' && ['game start', 'play opener'].includes(sequence.label.trim().toLowerCase())) continue;
    const chain = sequence.chain || [];
    const tool = resolveStepTool(project, sequence, chain.length);
    if (!tool) continue;
    // A wheel chain LONGER than the locked 3 steps (Jessica,
    // 2026-12-20: the stale 4-step 'all' chain — show, spin, hide,
    // spin again — hides the wheel on press 3 and re-spins it in
    // the same press, so it never stays hidden) is truncated to
    // the locked shape: show, spin, hide, one press per step. The
    // primary and hide buttons are taken from the chain itself —
    // the first step pointing at the wheel tool, and the step
    // pointing at its hide — so nothing is invented; a chain with
    // no identifiable primary or hide is left alone.
    if (tool.type === 'wheel' && chain.length > 3) {
      const controls = working?.controls || project.controls || [];
      const stepControl = (step: ChainStep) => step.kind === 'control' ? controls.find(c => c.id === step.refId) : undefined;
      const primaryStep = chain.find(step => stepControl(step)?.action === `tool.${tool.id}`);
      const primary = primaryStep ? stepControl(primaryStep) : undefined;
      const hideStep = primary ? chain.find(step => stepControl(step)?.action === `result.hide.${primary.id}`) : undefined;
      const hide = hideStep ? stepControl(hideStep) : undefined;
      if (primary && hide && primaryStep && hideStep) {
        if (!working) working = { ...project, controls: [...(project.controls || [])] };
        const canonical: ChainStep[] = [
          { id: primaryStep.id, kind: 'control', refId: primary.id, label: 'Wheel · Show wheel', timing: { mode: 'immediate' } },
          { id: chain[1]?.id || crypto.randomUUID(), kind: 'control', refId: primary.id, label: 'Wheel · Spin wheel', timing: { mode: 'immediate' } },
          { id: hideStep.id, kind: 'control', refId: hide.id, label: 'Wheel · Hide wheel', timing: { mode: 'immediate' } },
        ];
        working = {
          ...working,
          controls: working.controls.map(c => c.id === sequence.id
            ? { ...c, sequenceMode: 'per-press' as const, detail: 'Each press runs the next action; repeats after the last.', chain: canonical }
            : c),
        };
      }
      continue;
    }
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

/** The "Clear Board" button for Yippee Ki Yay, as project data
 *  (Jessica, 2026-12-17 as "Background only", renamed 2026-12-22).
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
 * a sequence named "Clear Board" is never duplicated. */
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
  const hasSequence = controls.some(c => c.action === 'sequence' && ((c.label === 'Clear Board' || c.label === 'Background only') || (c.chain || []).some(s => s.refId === show.id && s.kind === 'control')));
  if (!hasSequence) {
    controls.push({
      id: crypto.randomUUID(),
      label: 'Clear Board',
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

/** The "Mute background" button for Yippee Ki Yay, as project data.
 *
 * There is no button editor in the project UI — Jewel is the only
 * editor, and she failed on every attempt to add it (in-app Jewel
 * has been down since 2026-12-17 ~03:04 CST). The button therefore
 * has to be seeded by code, the way the Clear Board button is
 * seeded (seedBackgroundOnly above).
 *
 * The runtime already handles both actions (components/
 * RuntimeActionLayers.tsx fire(): 'overlay.background-mute' mutes
 * the background video loop sound, 'overlay.background-unmute'
 * turns it back on), and the dashboard already lists the target
 * (lib/dashboard-actions.ts "Overlay background"). So the seed is
 * two hidden single-action buttons plus the visible per-press
 * 2-step sequence Jessica locked ("Mute the background video
 * sound" then "Turn the background video sound back on"). Gated on
 * the Yippee project only — any other project is left untouched,
 * because nothing appears on a dashboard or overlay until the user
 * puts it there from the Library. Idempotent: existing buttons are
 * reused by action, and a sequence named "Mute background" is never
 * duplicated. */
function seedBackgroundMute(project: Project): Project {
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
  const mute = ensureButton('overlay.background-mute', 'Mute the background video sound', 'Mute the sound of the looping background video. The video keeps playing, only its sound is off.');
  const unmute = ensureButton('overlay.background-unmute', 'Turn the background video sound back on', 'Turn the sound of the looping background video back on.');
  const hasSequence = controls.some(c => c.action === 'sequence' && (c.label === 'Mute background' || (c.chain || []).some(s => s.refId === mute.id && s.kind === 'control')));
  if (!hasSequence) {
    controls.push({
      id: crypto.randomUUID(),
      label: 'Mute background',
      action: 'sequence',
      detail: 'Press once to mute the background video sound; press again to turn the sound back on.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      chain: [
        { id: crypto.randomUUID(), kind: 'control', refId: mute.id, label: 'Mute the background video sound', timing: { mode: 'immediate' } },
        { id: crypto.randomUUID(), kind: 'control', refId: unmute.id, label: 'Turn the background video sound back on', timing: { mode: 'immediate' } },
      ],
    });
  }
  if (controls.length === (project.controls || []).length) return project;
  return { ...project, controls };
}

/** Whether two Clip Cards carry the same saved card (same permanent
 *  frame/video-frame/bow and same current clip). Only the fields the
 *  sanitizer keeps are compared, so a second heal of an already-good
 *  card changes nothing and returns the same project reference. */
function sameClipCard(a: YouTubeClipCard, b: YouTubeClipCard): boolean {
  const box = (x: { x: number; y: number; width: number; height: number }, y: { x: number; y: number; width: number; height: number }) =>
    x.x === y.x && x.y === y.y && x.width === y.width && x.height === y.height;
  const sticker = (x: YouTubeClipCard["permanentCard"]["sticker"], y: YouTubeClipCard["permanentCard"]["sticker"]) =>
    x.asset === y.asset && box(x, y) && x.zIndex === y.zIndex && x.visible === y.visible;
  const clip = (x: YouTubeClipCard["currentClip"], y: YouTubeClipCard["currentClip"]): boolean => {
    if (!x || !y) return x === y;
    return x.videoId === y.videoId && x.title === y.title && x.startSeconds === y.startSeconds && x.durationSeconds === y.durationSeconds
      && x.fit === y.fit && x.scale === y.scale && x.offsetX === y.offsetX && x.offsetY === y.offsetY && x.volume === y.volume && x.muted === y.muted;
  };
  return a.cardId === b.cardId && a.permanentCard.frame.asset === b.permanentCard.frame.asset
    && box(a.permanentCard.videoFrame, b.permanentCard.videoFrame)
    && sticker(a.permanentCard.sticker, b.permanentCard.sticker)
    && a.permanentCard.buttonId === b.permanentCard.buttonId
    && clip(a.currentClip, b.currentClip);
}

/** The reusable YouTube Clip Card for Yippee Ki Yay (Jessica,
 *  2026-12-18): one permanent card/template on the project's
 *  `youtube` tool (`config.clipCard`). The card — frame, video-frame
 *  box, red bow sticker, button — stays the same between rounds;
 *  only the current clip is replaced. The seed mints the card from
 *  the clip's existing placement (the live look today) when none is
 *  saved, and sanitizes a malformed one into shape. A creator-chosen
 *  video frame or sticker position/size is never overwritten, and a
 *  staged current clip is kept. No button or sequence is minted:
 *  the card's one permanent button lives in the YouTube panel and
 *  runs its display → play → hide cycle from the live card state.
 *
 *  Gated on the Yippee project only, like seedBackgroundOnly.
 *  Idempotent: a second run finds the saved card already matching
 *  and returns the same project reference. */
function seedYippeeClipCard(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  let gameTools = project.gameTools || [];
  const youtube = gameTools.find(t => t.type === 'youtube' && t.enabled) || gameTools.find(t => t.type === 'youtube');
  if (!youtube) return project;
  const fallback = defaultYoutubeClipCard((youtube.config || {}).placement as YouTubePlacement | undefined);
  const card = safeYoutubeClipCard((youtube.config || {}).clipCard, fallback) ?? fallback;
  const saved = (youtube.config || {}).clipCard as YouTubeClipCard | undefined;
  if (saved && saved.cardId === YOUTUBE_CLIP_CARD_ID && sameClipCard(saved, card)) return project;
  const next: GameTool = { ...youtube, config: { ...youtube.config, clipCard: card } };
  gameTools = gameTools.map(t => t.id === youtube.id ? next : t);
  return { ...project, gameTools };
}

/** The working "Trivia" question-card cycle for Yippee Ki Yay, as
 *  project data (Jessica, 2026-12-17 20:33 CST: Trivia must be
 *  functioning correctly — the game is published with a complete
 *  200-question pool and NO way to draw from it).
 *
 *  Root cause, verified from the live published snapshot: the
 *  snapshot holds the "Trivia Question List (200)" trivia-list
 *  pool and NO question-card tool at all, and NO control labeled
 *  "Trivia" — so there is no Trivia button that draws a question
 *  card on the frame, and the repair (which can only re-point
 *  existing steps) had nothing to repair. A question card draws
 *  from tool.config.poolId (lib/question-cards questionPool), so
 *  the seed guarantees the card exists, is pooled on the trivia
 *  list, is on the overlay, and has its three single-action
 *  buttons plus the ONE "Trivia" 3-step per-press cycle (draw →
 *  reveal → hide) that drives them. Draw-first is enforced by
 *  the card engine itself (cardTransition 'show' draws before
 *  anything shows; an empty pool throws and commits nothing).
 *
 *  Gated on the Yippee project only, like seedBackgroundOnly.
 *  Idempotent: a second run finds the card, the buttons and the
 *  canonical cycle already in place and returns the same project
 *  reference. One card per project (the owner ruling): an existing
 *  question card is reused and re-enabled, never duplicated. */
function seedTriviaQuestionCardCycle(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const pool = (project.gameTools || []).find(t => t.type === 'trivia-list' && t.enabled);
  if (!pool) return project;
  const poolId = pool.id;
  let gameTools = project.gameTools || [];
  let controls = [...(project.controls || [])];
  let changed = false;
  // 1. The question-card tool: the card named "Trivia" first
  // (re-enabled if it was disabled), else any enabled question
  // card, else any question card at all; only when none exists is
  // one minted. A reused card keeps its design — only a missing
  // poolId, a disabled flag, or a missing overlay placement is
  // repaired, so a creator's card styling is never overwritten.
  let tool = gameTools.find(t => t.type === 'question-card' && norm(t.name) === 'trivia')
    || gameTools.find(t => t.type === 'question-card' && t.enabled)
    || gameTools.find(t => t.type === 'question-card');
  if (tool) {
    if ((tool.config || {}).poolId !== poolId || tool.enabled !== true || tool.inOverlayBuild !== true || tool.inToolbox !== true) {
      tool = { ...tool, enabled: true, inToolbox: true, inOverlayBuild: true, config: { ...tool.config, poolId } };
      gameTools = gameTools.map(t => t.id === tool!.id ? tool! : t);
      changed = true;
    }
  } else {
    const id = 'card-' + crypto.randomUUID();
    const design = { backgroundKey: '', fontFamily: 'Arial, sans-serif', fontSize: 48, textColor: '#ffffff', backgroundColor: '#101827', accentColor: '#20e8ff', borderRadius: 18, alignment: 'center', vertical: 'center', padding: 28, width: 65, height: 25, x: 17.5, y: 30, marginTop: 6, marginBottom: 6, marginLeft: 5, marginRight: 5, entrance: 'fade', exit: 'fade', entranceSeconds: .5, exitSeconds: .5, delaySeconds: 0, outline: 0, glow: 0 };
    tool = { id, type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { questionCard: { ...design }, answerCard: { ...design }, poolId } };
    gameTools = [...gameTools, tool];
    changed = true;
  }
  const cardTool: GameTool = tool;
  // 1b. The frame (Jessica, 2026-12-17): the seeded Trivia card
  // was minted with backgroundKey '' and a reused card only got
  // poolId/enabled/overlay repaired — never a missing backgroundKey
  // — so the card rendered with the default dark design instead of
  // the Yippee frame image. Fill a missing backgroundKey on the
  // card tools (the one question card and every random picker
  // sharing it) from the Library frame; a creator-chosen key is
  // never overwritten, and without the frame asset in the project
  // there is nothing to fill from. Idempotent: a second run finds
  // every backgroundKey already set and changes nothing.
  const frameKey = questionCardFrameKey({ ...project, gameTools });
  if (frameKey) {
    const framed = withQuestionCardFrameIfMissing({ ...project, gameTools, controls }, frameKey);
    if (framed.count > 0) { gameTools = framed.project.gameTools; changed = true; }
  }
  // 2. The three single-action buttons the cycle steps point at,
  // reused by action exactly as the editor and the repair do.
  const workingForButtons: Project = { ...project, gameTools, controls };
  const ensureButton = (action: string, label: string): ProjectEvent => {
    const existing = controls.find(c => c.action === action);
    if (existing) return existing;
    const button = assignControlAction(workingForButtons, { id: crypto.randomUUID(), label, action: '', detail: '', sequenceOnly: true }, action);
    controls = [...controls, button];
    changed = true;
    return button;
  };
  const show = ensureButton(`cards.show.${cardTool.id}`, 'Trivia · Show question');
  const reveal = ensureButton(`cards.reveal.${cardTool.id}`, 'Trivia · Reveal answer');
  const clear = ensureButton(`cards.clear.${cardTool.id}`, 'Trivia · Hide card');
  // 3. The ONE "Trivia" cycle: 3 steps, draw → reveal → hide, one
  // press per step. Any sequence called "Trivia" is rewritten to
  // this shape in place (same id, so dashboard references
  // survive); a missing one is minted. Other sequences — "Trivia
  // Round Start", "Trivia Cards", Game Start — are untouched.
  const chainOk = (seq: ProjectEvent): boolean => {
    const chain = seq.chain || [];
    return seq.buttonMode === 'chain' && seq.sequenceMode === 'per-press'
      && (seq.toolIds || []).length === 1 && seq.toolIds![0] === cardTool.id
      && chain.length === 3
      && chain[0]?.kind === 'control' && chain[0]?.refId === show.id
      && chain[1]?.kind === 'control' && chain[1]?.refId === reveal.id
      && chain[2]?.kind === 'control' && chain[2]?.refId === clear.id;
  };
  const canonicalChain = (oldChain: ChainStep[]): ChainStep[] => ([
    { id: oldChain[0]?.id || crypto.randomUUID(), kind: 'control', refId: show.id, label: 'Trivia · Show question', timing: { mode: 'immediate' } },
    { id: oldChain[1]?.id || crypto.randomUUID(), kind: 'control', refId: reveal.id, label: 'Trivia · Reveal answer', timing: { mode: 'immediate' } },
    { id: oldChain[2]?.id || crypto.randomUUID(), kind: 'control', refId: clear.id, label: 'Trivia · Hide card', timing: { mode: 'immediate' } },
  ]);
  const triviaSequences = controls.filter(c => c.action === 'sequence' && norm(c.label || '') === 'trivia');
  if (!triviaSequences.length) {
    controls = [...controls, {
      id: crypto.randomUUID(),
      label: 'Trivia',
      action: 'sequence',
      detail: 'Each press runs the next action; repeats after the last.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      toolIds: [cardTool.id],
      chain: canonicalChain([]),
    }];
    changed = true;
  } else {
    controls = controls.map((c): ProjectEvent => {
      if (!(c.action === 'sequence' && norm(c.label || '') === 'trivia')) return c;
      if (chainOk(c)) return c;
      changed = true;
      return { ...c, buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [cardTool.id], chain: canonicalChain(c.chain || []) };
    });
  }
  if (!changed) return project;
  return { ...project, gameTools, controls };
}

/** The working "Pick Five" random-picker cycle for Yippee Ki Yay, as
 *  project data (Jessica, 2026-12-20 05:27 CST: fix it if it is
 *  broken — the live test stopped at Pick Five press 1, which showed
 *  nothing on the overlay).
 *
 *  Root cause, verified from the code at main 28ef6dc: the Pick Five
 *  sequence runs in sequenceMode "all" instead of "per-press", so one
 *  press runs draw AND hide in the same instant — the topic is drawn
 *  and immediately removed before the overlay ever renders it, while
 *  the dashboard still reports "action triggered". Trivia never hit
 *  this because seedTriviaQuestionCardCycle above rewrites the
 *  "Trivia" sequence to per-press on every heal; Pick Five had no
 *  equivalent seed and relied on the generic repairCycleSequenceModes,
 *  which only fixes the mode when resolveStepTool resolves the picker
 *  — fragile here, because a card-list and a picker can both be named
 *  "Pick Five" and an exact-name match on the list is not a cycle
 *  tool, so the mode stayed "all" through every heal.
 *
 *  The seed guarantees the picker exists, the ONE shared toggle
 *  button cards.toggle.<pickerId> exists, and the ONE "Pick Five"
 *  2-step per-press cycle (draw → hide) that drives it — the locked
 *  shape (Jessica, 2026-12-17): a random picker is 2 steps sharing
 *  one toggle. Any sequence called "Pick Five" is rewritten to this
 *  shape in place (same id, so dashboard references survive); a
 *  missing one is minted. The pool, the picker's listId and the draw
 *  path are untouched — the evidence ruled those out as the cause.
 *
 *  2026-12-21: the seed never ran at all on the live document. The
 *  live picker is named "Pick Five Challenge Draw", so the
 *  exact-name lookup (norm(name) === 'pick five') found no picker
 *  and the seed returned the project unchanged — the mis-wired
 *  4-step "all" chain (reset timer, draw card, show timer, START
 *  timer) survived every heal, so one press of "Pick Five" started
 *  the timer without the Start/Pause Timer button, which is 100%
 *  required to trigger the timer and can never be bypassed
 *  (Jessica, 2026-12-21). The picker is therefore found by TOOL —
 *  the Yippee card-source random-picker that is not dashboard-only
 *  (exactly one exists; the clip pickers are dashboard-only and
 *  Would You Rather draws images) — and a sequence is rewritten
 *  when it is called "Pick Five", when its toolIds point at the
 *  picker, or when its label is a "Pick Five …" variant ("Pick Five
 *  Challenge", "Pick 5", "PickFive"). Steps alone never qualify a
 *  sequence: a sequence named for another tool may point at the
 *  shared toggle as a step target and must not be rewritten into a
 *  Pick Five cycle.
 *  The picker is never renamed: its name is user-facing.
 *
 *  Gated on the Yippee project only, like seedTriviaQuestionCardCycle.
 *  Idempotent: a second run finds the picker, the toggle and the
 *  canonical cycle already in place and returns the same project
 *  reference. */
function seedPickFiveCycle(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  // The picker, found by TOOL — not by name. The live picker is
  // named "Pick Five Challenge Draw", so an exact-name lookup never
  // finds it and the seed used to return the project unchanged. The
  // card-source random-picker that is not dashboard-only is the
  // Pick Five picker by construction: exactly one exists on Yippee
  // (the wheel draw's one() assumes the same), the clip pickers are
  // dashboard-only, and Would You Rather draws images. An exact
  // "Pick Five" name still wins when present, so a project that
  // already has the canonical name is untouched; an ambiguous set
  // of card-source pickers returns null and the seed changes
  // nothing rather than guessing.
  const pickers = (project.gameTools || []).filter(t => t.type === 'random-picker' && t.enabled);
  const picker = pickers.find(t => norm(t.name) === 'pick five')
    || (() => {
      const cardSource = pickers.filter(t => (t.config || {}).source === 'cards' && (t.config || {}).dashboardOnly !== true);
      if (cardSource.length === 1) return cardSource[0];
      return cardSource.find(t => norm(t.name).startsWith('pick five')) || null;
    })();
  if (!picker) return project;
  const pickerId = picker.id;
  let controls = [...(project.controls || [])];
  let changed = false;
  // The one shared toggle button, reused by action exactly as the
  // editor and the repair do; minted sequenceOnly if missing.
  const workingForButtons: Project = { ...project, controls };
  let toggle = controls.find(c => c.action === `cards.toggle.${pickerId}`);
  if (!toggle) {
    toggle = assignControlAction(workingForButtons, { id: crypto.randomUUID(), label: 'Pick Five · Draw / hide', action: '', detail: '', sequenceOnly: true }, `cards.toggle.${pickerId}`);
    controls = [...controls, toggle];
    changed = true;
  }
  const toggleButton: ProjectEvent = toggle;
  const chainOk = (seq: ProjectEvent): boolean => {
    const chain = seq.chain || [];
    return seq.buttonMode === 'chain' && seq.sequenceMode === 'per-press'
      && (seq.toolIds || []).length === 1 && seq.toolIds![0] === pickerId
      && chain.length === 2
      && chain[0]?.kind === 'control' && chain[0]?.refId === toggleButton.id
      && chain[1]?.kind === 'control' && chain[1]?.refId === toggleButton.id;
  };
  const canonicalChain = (oldChain: ChainStep[]): ChainStep[] => ([
    { id: oldChain[0]?.id || crypto.randomUUID(), kind: 'control', refId: toggleButton.id, label: 'Pick Five · Draw topic', timing: { mode: 'immediate' } },
    { id: oldChain[1]?.id || crypto.randomUUID(), kind: 'control', refId: toggleButton.id, label: 'Pick Five · Hide topic', timing: { mode: 'immediate' } },
  ]);
  // The ONE "Pick Five" cycle: 2 steps, draw → hide, one press per
  // step, both pointing at the shared toggle. A sequence is a Pick
  // Five sequence when it is called "Pick Five", when its toolIds
  // point at the picker, or when its label is a "Pick Five …"
  // variant ("Pick Five Challenge", "Pick 5", "PickFive" — the
  // compact form, spaces removed, catches "Pick 5" and "PickFive"
  // too): the label names the picker whatever its steps point at,
  // including a mis-wired variant whose steps all resolve to timer
  // actions, where the button plays the timer instead of calling
  // the card. Steps alone never qualify a sequence: a sequence
  // named for another tool may point at the shared toggle as a step
  // target (the Clip Card button does in the tests) and must not be
  // rewritten into a Pick Five cycle. A sequence found here is
  // rewritten to the canonical shape in place (same id, so
  // dashboard references survive); a missing one is minted. Other
  // sequences are untouched.
  const isPickFiveSequence = (seq: ProjectEvent): boolean => {
    if (seq.action !== 'sequence') return false;
    const label = norm(seq.label || '');
    if (label === 'pick five') return true;
    if ((seq.toolIds || []).includes(pickerId)) return true;
    const compact = label.replace(/ /g, '');
    return compact.startsWith('pickfive') || compact.startsWith('pick5');
  };
  const pickFiveSequences = controls.filter(isPickFiveSequence);
  if (!pickFiveSequences.length) {
    controls = [...controls, {
      id: crypto.randomUUID(),
      label: 'Pick Five',
      action: 'sequence',
      detail: 'Each press runs the next action; repeats after the last.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      toolIds: [pickerId],
      chain: canonicalChain([]),
    }];
    changed = true;
  } else {
    controls = controls.map((c): ProjectEvent => {
      if (!isPickFiveSequence(c)) return c;
      if (chainOk(c)) return c;
      changed = true;
      return { ...c, buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [pickerId], chain: canonicalChain(c.chain || []) };
    });
  }
  if (!changed) return project;
  return { ...project, controls };
}

/** The Yippee draw-target render gate (Jessica, 2026-12-21): PR
 *  #340 fixed the Pick Five chain, the deploy went live, the heal
 *  ran, and the card IS drawn and staged — but the card never
 *  renders on the overlay. The Pick Five picker's `inOverlayBuild`
 *  is false in the staging document, and QuestionCards only renders
 *  tools that are enabled AND inOverlayBuild — so a false picker
 *  never renders, and its timer never shows either. The draw still
 *  succeeds, so the status reads a clean "Wheel → Pick Five" with
 *  no error: a silent failure. The heal never touched
 *  inOverlayBuild, so no heal could fix it (diagnosed live
 *  2026-12-21 04:49–05:03 CST: no "Pick Five Challenge Draw"
 *  PickerHostPanel anywhere on the staging dashboard, while Trivia
 *  renders correctly — so the frame is present and the cause is
 *  the render gate, not the chain or the frame).
 *
 *  This repair forces every wheel draw target that renders a card
 *  — the Trivia question-card, the Pick Five card picker, and the
 *  Would You Rather image picker — to inOverlayBuild: true when
 *  it is enabled and has a valid pool. The targets are found by
 *  tool, the same structural lookup as the wheel draw itself
 *  (lib/yippee-wheel-draw): the one enabled question-card, the
 *  card-source random-picker that is not dashboard-only, and the
 *  image-source random-picker — never by picker name. A picker
 *  that is disabled, dashboard-only, or pool-less is left alone:
 *  forcing it into the overlay build would surface a broken tool
 *  on the overlay. The clip pickers are dashboard-only by design
 *  and are never touched here (seedYippeeClipLists owns them). No
 *  picker is renamed and no chain is changed — this repairs the
 *  render-gate fields only.
 *
 *  "Valid pool" is the draw's own test, via pickerCards
 *  (lib/card-lists): a card picker whose listId resolves to an
 *  enabled card-list with at least one card, an image picker
 *  whose asset pool resolves to at least one image, and a
 *  question-card whose poolId points at an enabled trivia-list.
 *  A pool-less picker is left alone because its draw throws —
 *  that failure carries an error in the status line, not a
 *  silent render miss, and belongs to the pool, not the gate.
 *
 *  Gated on the Yippee project only, like the other seeds.
 *  Idempotent: a second run finds every target already in the
 *  overlay build and returns the same project reference. */
function repairYippeeDrawTargetRenderGate(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const tools = project.gameTools || [];
  const targets: GameTool[] = [];
  // Trivia: the question-card the wheel draw stages on
  // (draw-stage). The Trivia seed already repairs this card's
  // overlay flag; this is the same rule stated once for every
  // draw target, so a card the seed missed is still caught.
  // Valid pool: poolId points at an enabled trivia-list.
  const trivia = tools.find(t => t.type === 'question-card' && norm(t.name) === 'trivia')
    || tools.find(t => t.type === 'question-card' && t.enabled)
    || tools.find(t => t.type === 'question-card');
  if (trivia && trivia.enabled === true) {
    const pool = tools.find(t => t.id === (trivia.config || {}).poolId && t.type === 'trivia-list' && t.enabled === true);
    if (pool) targets.push(trivia);
  }
  // Pick Five: every card-source random-picker that is not
  // dashboard-only (exactly one exists on Yippee; the clip
  // pickers are dashboard-only). Valid pool: pickerCards
  // resolves at least one card from its list.
  for (const picker of tools.filter(t => t.type === 'random-picker' && t.enabled === true && (t.config || {}).source === 'cards' && (t.config || {}).dashboardOnly !== true)) {
    if (pickerCards(project, picker).length > 0) targets.push(picker);
  }
  // Would You Rather: every image-source random-picker. Valid
  // pool: pickerCards resolves at least one image from its
  // asset pool.
  for (const picker of tools.filter(t => t.type === 'random-picker' && t.enabled === true && (t.config || {}).source === 'images')) {
    if (pickerCards(project, picker).length > 0) targets.push(picker);
  }
  let gameTools = tools;
  let changed = false;
  for (const target of targets) {
    if (target.inOverlayBuild === true) continue;
    gameTools = gameTools.map(t => t.id === target.id ? { ...t, inOverlayBuild: true } : t);
    changed = true;
  }
  if (!changed) return project;
  return { ...project, gameTools };
}

/** The Pick Five topics as individual black cards (Jessica,
 *  2026-12-21 05:19 and 06:25 CST): the 298 topics sit in the pool
 *  as one single list of plain words ({id, text, design:{}}), never
 *  separated into their own individual cards — so the overlay
 *  shows the "Pick Five Challenge Draw" box pulling the ENTIRE
 *  list at once, and the drawn topic never lands on a card of its
 *  own. Her locked spec: each topic exists in its pool already
 *  written out on its own black background card, and the randomly
 *  drawn topic lands on the question card just like the Trivia
 *  question, with the timer and the scores appearing the same way
 *  every time the question card appears.
 *
 *  This repair stamps the black-card design into every entry of
 *  the Pick Five list — backgroundColor black, textColor white —
 *  so each topic IS its own black card in the data, matching the
 *  spec literally. The draw already returns the entry's design as
 *  selectedDesign (lib/question-cards cardTransition), and
 *  QuestionCards merges it over the picker tool's design
 *  (components/QuestionCards.tsx: the picked card's own design
 *  wins, except the frame backgroundKey, which the tool keeps) —
 *  so a stamped entry renders white text on its own black card,
 *  and the frame art is untouched. An entry that already carries
 *  the black-card design is left alone, and any other design
 *  fields an entry already has are preserved — only the two
 *  black-card fields are set. A malformed entry (no id, no text)
 *  is skipped: the draw never sees it (lib/card-lists listCards),
 *  so stamping it would be inventing data. The list, the picker,
 *  the pool and the draw path are untouched — only the entries'
 *  designs change — and Trivia's entries are never touched.
 *
 *  The picker is found by TOOL, the same structural lookup as
 *  seedPickFiveCycle (the name "Pick Five" wins; else the one
 *  card-source random-picker that is not dashboard-only; else a
 *  "Pick Five …" name prefix) — never by the live name "Pick Five
 *  Challenge Draw" alone. The list is the picker's own listId:
 *  a picker with no list, or a list that is missing or disabled,
 *  is left alone rather than guessed at.
 *
 *  Gated on the Yippee project only, like the other seeds.
 *  Idempotent: a second run finds every entry already stamped
 *  and returns the same project reference. */
export const PICK_FIVE_ENTRY_CARD_DESIGN: Record<string, string> = { backgroundColor: '#000000', textColor: '#ffffff' };

function stampPickFiveEntryCardDesigns(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const pickers = (project.gameTools || []).filter(t => t.type === 'random-picker' && t.enabled);
  const picker = pickers.find(t => norm(t.name) === 'pick five')
    || (() => {
      const cardSource = pickers.filter(t => (t.config || {}).source === 'cards' && (t.config || {}).dashboardOnly !== true);
      if (cardSource.length === 1) return cardSource[0];
      return cardSource.find(t => norm(t.name).startsWith('pick five')) || null;
    })();
  if (!picker) return project;
  const list = (project.gameTools || []).find(t => t.type === 'card-list' && t.id === (picker.config || {}).listId);
  if (!list || list.enabled !== true) return project;
  const cards = Array.isArray((list.config || {}).cards) ? (list.config as { cards: unknown[] }).cards : [];
  let changed = false;
  const stamped = cards.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const card = entry as { id?: unknown; text?: unknown; design?: unknown };
    if (typeof card.id !== 'string' || typeof card.text !== 'string' || !card.text.trim()) return entry;
    const design = (card.design && typeof card.design === 'object' ? card.design : {}) as Record<string, unknown>;
    if (design.backgroundColor === PICK_FIVE_ENTRY_CARD_DESIGN.backgroundColor && design.textColor === PICK_FIVE_ENTRY_CARD_DESIGN.textColor) return entry;
    changed = true;
    return { ...card, design: { ...design, ...PICK_FIVE_ENTRY_CARD_DESIGN } };
  });
  if (!changed) return project;
  return { ...project, gameTools: (project.gameTools || []).map(t => t.id === list.id ? { ...list, config: { ...list.config, cards: stamped } } : t) };
}

/** The Wheel cycle for Yippee Ki Yay (Jessica, 2026-12-20 06:52
 *  CST): press 1 the wheel APPEARS on the overlay, press 2 it
 *  SPINS, press 3 it HIDES. The wheel is the entry point for the
 *  whole game — it spins and draws the task from the category's
 *  pool behind the scenes, then the host presses that category's
 *  button to put the drawn task on the overlay — so until the
 *  wheel works, Trivia and Pick Five cannot be tested at all.
 *
 *  Before this seed, the Wheel sequence ran in sequenceMode
 *  'all' (the exact Pick Five bug): one press ran all 3 steps —
 *  show, re-spin, hide — in one synchronous pass, so the wheel
 *  was added then removed before the overlay ever rendered it.
 *  No error, and the event log still said "Wheel → action
 *  triggered". There was no dedicated Wheel seed, and the generic
 *  repairCycleSequenceModes only fixes the mode when the chain is
 *  exactly 3 steps and the tool resolves — the live chain may
 *  carry a 4th highlight step from the older press-3 spec, so
 *  the generic repair could not be relied on.
 *
 *  The seed guarantees the wheel tool exists, the ONE shared
 *  primary button tool.<wheelId> exists, the hide button
 *  result.hide.<primaryId> exists, and the ONE "Wheel" 3-step
 *  per-press cycle (show → spin → hide) that drives them — the
 *  locked shape: steps 1-2 share the primary button, step 3 is
 *  the hide. Press 1 fires the primary, and the runtime puts the
 *  wheel run on the overlay with no auto-expiry (components/
 *  RuntimeActionLayers.tsx playTool: a wheel run is Infinity,
 *  removed only by an explicit hide, a Reset, or a re-spin);
 *  press 2 fires the primary again, re-spinning to a new random
 *  segment; press 3 fires the hide, removing the run. Any
 *  sequence called "Wheel" is rewritten to this shape in place
 *  (same id, so dashboard references survive); a missing one is
 *  minted. The six wheel slots stay exactly as they are in the
 *  tool config, and the wheel draw (lib/yippee-wheel-draw.ts) is
 *  untouched. Play Opener is intentionally 'all' and is not a
 *  cycle — it is not touched.
 *
 *  Gated on the Yippee project only, like seedPickFiveCycle.
 *  Idempotent: a second run finds the wheel, the buttons and the
 *  canonical cycle already in place and returns the same project
 *  reference. */
function seedWheelCycle(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const wheel = (project.gameTools || []).find(t => t.type === 'wheel' && t.enabled && norm(t.name) === 'game wheel')
    || (project.gameTools || []).find(t => t.type === 'wheel' && t.enabled);
  if (!wheel) return project;
  const wheelId = wheel.id;
  let controls = [...(project.controls || [])];
  let changed = false;
  // The one shared primary button, reused by action exactly as the
  // editor and the repair do; minted sequenceOnly if missing.
  const workingForButtons: Project = { ...project, controls };
  let primary = controls.find(c => c.action === `tool.${wheelId}`);
  if (!primary) {
    primary = assignControlAction(workingForButtons, { id: crypto.randomUUID(), label: 'Spin wheel', action: '', detail: '', sequenceOnly: true }, `tool.${wheelId}`);
    controls = [...controls, primary];
    changed = true;
  }
  const primaryButton: ProjectEvent = primary;
  // The hide button hangs off the primary, exactly as the repair
  // mints it (result.hide.<primaryId>).
  let hide = controls.find(c => c.action === `result.hide.${primaryButton.id}`);
  if (!hide) {
    hide = {
      ...assignControlAction({ ...workingForButtons, controls }, { id: crypto.randomUUID(), label: 'Hide Game Wheel', action: '', detail: '', sequenceOnly: true }, `result.hide.${primaryButton.id}`),
      detail: 'Stop this item and remove its result from the overlay.',
    };
    controls = [...controls, hide];
    changed = true;
  }
  const hideButton: ProjectEvent = hide;
  // The ONE "Wheel" cycle: 3 steps, show → spin → hide, one press
  // per step, steps 1-2 sharing the primary button, step 3 the
  // hide. Any sequence called "Wheel" is rewritten to this shape
  // in place (same id, so dashboard references survive); a missing
  // one is minted. Other sequences are untouched.
  const chainOk = (seq: ProjectEvent): boolean => {
    const chain = seq.chain || [];
    return seq.buttonMode === 'chain' && seq.sequenceMode === 'per-press'
      && (seq.toolIds || []).length === 1 && seq.toolIds![0] === wheelId
      && chain.length === 3
      && chain[0]?.kind === 'control' && chain[0]?.refId === primaryButton.id
      && chain[1]?.kind === 'control' && chain[1]?.refId === primaryButton.id
      && chain[2]?.kind === 'control' && chain[2]?.refId === hideButton.id;
  };
  const canonicalChain = (oldChain: ChainStep[]): ChainStep[] => ([
    { id: oldChain[0]?.id || crypto.randomUUID(), kind: 'control', refId: primaryButton.id, label: 'Wheel · Show wheel', timing: { mode: 'immediate' } },
    { id: oldChain[1]?.id || crypto.randomUUID(), kind: 'control', refId: primaryButton.id, label: 'Wheel · Spin wheel', timing: { mode: 'immediate' } },
    { id: oldChain[2]?.id || crypto.randomUUID(), kind: 'control', refId: hideButton.id, label: 'Wheel · Hide wheel', timing: { mode: 'immediate' } },
  ]);
  // A wheel sequence is recognized by more than its label (Jessica,
  // 2026-12-20: press 2 did not spin the wheel on the live site): the
  // live chain may be labeled "Game Wheel" instead of "Wheel", or a
  // step may point at a stale button instead of the shared primary —
  // and a label-only match would leave it unrepaired. A sequence is
  // the wheel cycle when its label is Wheel / Game Wheel, when it
  // drives exactly this wheel tool, or when every control step in
  // its chain points at the wheel's own primary or hide button. A
  // multi-tool opening (Game Start, Play Opener) matches none of
  // those — its label, tool list and chain all reach beyond the
  // wheel — so it is never rewritten here.
  const isWheelSequence = (c: ProjectEvent): boolean => {
    if (c.action !== 'sequence') return false;
    const label = norm(c.label || '');
    if (label === 'wheel' || label === 'game wheel') return true;
    if ((c.toolIds || []).length === 1 && c.toolIds![0] === wheelId) return true;
    const chainRefs = (c.chain || []).filter(s => s.kind === 'control').map(s => s.refId);
    return chainRefs.length > 0 && chainRefs.every(id => id === primaryButton.id || id === hideButton.id);
  };
  const wheelSequences = controls.filter(isWheelSequence);
  if (!wheelSequences.length) {
    controls = [...controls, {
      id: crypto.randomUUID(),
      label: 'Wheel',
      action: 'sequence',
      detail: 'Each press runs the next action; repeats after the last.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      toolIds: [wheelId],
      chain: canonicalChain([]),
    }];
    changed = true;
  } else {
    controls = controls.map((c): ProjectEvent => {
      if (!isWheelSequence(c)) return c;
      if (chainOk(c)) return c;
      changed = true;
      return { ...c, buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [wheelId], chain: canonicalChain(c.chain || []) };
    });
  }
  if (!changed) return project;
  return { ...project, controls };
}

/** The Would You Rather cycle for Yippee Ki Yay (Jessica,
 *  2026-12-20 07:11 CST): until the wheel works, Would You Rather
 *  is the ONLY task that can be tested at all, because the host
 *  can pick a specific picture with the chooser (PR #326), which
 *  stages it in place of the random draw — so the WYR button must
 *  work on its own. Press 1 shows the drawn or chosen picture on
 *  the overlay; press 2 hides it.
 *
 *  Before this seed, the WYR sequence had no dedicated seed, and
 *  the generic repairCycleSequenceModes could NOT resolve it by
 *  name at all: the picker is named "W U Rather Draw" but the
 *  sequence/tile is labeled "Would You Rather" — norm("would
 *  you rather") vs norm("w u rather draw") share no containment,
 *  so findNamedTool returns null. If the live WYR sequence were
 *  in mode 'all', it would stay 'all' through every heal — one
 *  press draws+hide, nothing appears — and never be repaired.
 *
 *  The seed guarantees the image-source picker exists, the ONE
 *  shared toggle button cards.toggle.<pickerId> exists, and the
 *  ONE "Would You Rather" 2-step per-press cycle (draw → hide)
 *  that drives it — the locked shape for a random picker. The
 *  toggle shows a chooser-staged choice on press 1 instead of a
 *  fresh random draw (lib/question-cards.ts), so the chooser
 *  flow and the random flow both run through the same button.
 *  Any sequence called "Would You Rather" (or "W U Rather Draw",
 *  or already pointed at this picker) is rewritten to this shape
 *  in place (same id); a missing one is minted. The pool, the
 *  picker's listId and the draw path are untouched.
 *
 *  Gated on the Yippee project only, like seedPickFiveCycle.
 *  Idempotent: a second run finds the picker, the toggle and the
 *  canonical cycle already in place and returns the same project
 *  reference. */
function seedWyrCycle(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const picker = (project.gameTools || []).find(t => t.type === 'random-picker' && t.enabled && (t.config || {}).source === 'images')
    || (project.gameTools || []).find(t => t.type === 'random-picker' && t.enabled && norm(t.name) === 'w u rather draw');
  if (!picker) return project;
  const pickerId = picker.id;
  let controls = [...(project.controls || [])];
  let changed = false;
  // The one shared toggle button, reused by action exactly as the
  // editor and the repair do; minted sequenceOnly if missing.
  const workingForButtons: Project = { ...project, controls };
  let toggle = controls.find(c => c.action === `cards.toggle.${pickerId}`);
  if (!toggle) {
    toggle = assignControlAction(workingForButtons, { id: crypto.randomUUID(), label: 'W U Rather Draw · Draw / hide', action: '', detail: '', sequenceOnly: true }, `cards.toggle.${pickerId}`);
    controls = [...controls, toggle];
    changed = true;
  }
  const toggleButton: ProjectEvent = toggle;
  // The ONE "Would You Rather" cycle: 2 steps, draw → hide, one
  // press per step, both pointing at the shared toggle. Any
  // sequence for this picker is rewritten to this shape in place
  // (same id, so dashboard references survive); a missing one is
  // minted. Other sequences are untouched.
  const isWyrSequence = (c: ProjectEvent): boolean => c.action === 'sequence'
    && (norm(c.label || '') === 'would you rather' || norm(c.label || '') === 'w u rather draw' || (c.toolIds || []).includes(pickerId));
  const chainOk = (seq: ProjectEvent): boolean => {
    const chain = seq.chain || [];
    return seq.buttonMode === 'chain' && seq.sequenceMode === 'per-press'
      && (seq.toolIds || []).length === 1 && seq.toolIds![0] === pickerId
      && chain.length === 2
      && chain[0]?.kind === 'control' && chain[0]?.refId === toggleButton.id
      && chain[1]?.kind === 'control' && chain[1]?.refId === toggleButton.id;
  };
  const canonicalChain = (oldChain: ChainStep[]): ChainStep[] => ([
    { id: oldChain[0]?.id || crypto.randomUUID(), kind: 'control', refId: toggleButton.id, label: 'Would You Rather · Draw image', timing: { mode: 'immediate' } },
    { id: oldChain[1]?.id || crypto.randomUUID(), kind: 'control', refId: toggleButton.id, label: 'Would You Rather · Hide image', timing: { mode: 'immediate' } },
  ]);
  const wyrSequences = controls.filter(isWyrSequence);
  if (!wyrSequences.length) {
    controls = [...controls, {
      id: crypto.randomUUID(),
      label: 'Would You Rather',
      action: 'sequence',
      detail: 'Each press runs the next action; repeats after the last.',
      buttonMode: 'chain',
      sequenceMode: 'per-press',
      toolIds: [pickerId],
      chain: canonicalChain([]),
    }];
    changed = true;
  } else {
    controls = controls.map((c): ProjectEvent => {
      if (!isWyrSequence(c)) return c;
      if (chainOk(c)) return c;
      changed = true;
      return { ...c, buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [pickerId], chain: canonicalChain(c.chain || []) };
    });
  }
  if (!changed) return project;
  return { ...project, controls };
}

/** The Clip Card cycle for Yippee Ki Yay (Jessica, 2026-12-20):
 *  the Clip Card button is a 2-press sequence — display the staged
 *  card (and play it: the clip starts the moment the card appears)
 *  → hide it — and NO code enforced its shape:
 *  seedYippeeClipCard only seeds the clip-card config data, not the
 *  button sequence, and the generic repairCycleSequenceModes only
 *  covers question-card 3-step, random-picker 2-step and wheel
 *  3-step — YouTube tools are NOT covered. If the sequence were in
 *  mode 'all', one press would show+play+hide and nothing would
 *  appear, and its live press behavior has never been tested (no
 *  test run has reached Step 4 Clip Card yet).
 *
 *  On 2026-12-20 15:56–15:57 CST Jessica reported the staged clip
 *  card never reached the overlay — pressing the button replayed
 *  the Yippee Ki Yay drop video instead. The live chain pointed at
 *  the drop video's play/stop controls: the button was renamed
 *  "Clip Card" on 2026-12-18 without ever being rewired, and the
 *  old seed deliberately preserved the chain on the assumption that
 *  "the steps' existing targets are the live wiring" — they were
 *  not. This seed now rewrites the chain to the canonical shape:
 *  two hidden step controls carrying the clip-card actions
 *  (youtube.clip.display / hide, lib/youtube.ts), which the
 *  dashboards translate into the YouTube display/hide command for
 *  the live card state. The drop-video steps are gone — the
 *  button can never play the drop video again — and the
 *  separate "Play Yippee-Ki-Yay Drop" button is untouched. A
 *  third step used to play the displayed card; the 2026-12-20
 *  17:35 deploy re-check found press 2 starting playback instead
 *  of hiding the card, which is not the spec (Jessica, 2026-12-20
 *  16:03 CST: the card appears full screen and the next press
 *  hides it) — so display now plays, and there is no play step.
 *  A stale play step control from the old three-step chain is left
 *  in place, hidden and unreferenced — the seed never deletes
 *  controls, like the old placeholder steps it also leaves behind
 *  — and the play command translation is kept so such a step
 *  would resume, never error.
 *
 *  The card appears full screen over the background and stays up
 *  until the hide press (Jessica, 2026-12-20 16:03 CST); it never
 *  hides on its own — unlike the Yippee clip and the opening
 *  sequence clip, which play on one press and hide as soon as they
 *  finish. The sequence must NOT be anchored to the youtube tool:
 *  both dashboards intercept a control whose toolIds include an
 *  enabled youtube tool (the draft trigger() opens the private
 *  YouTube search instead of firing it; the published perform()
 *  no-ops it), so setting toolIds to [youtubeId] would break the
 *  button outright. A missing Clip Card sequence is NOT minted —
 *  invented steps would point at nothing the host staged.
 *
 *  Gated on the Yippee project only, like the other seeds.
 *  Idempotent: a second run finds the canonical cycle already in
 *  place and returns the same project reference. */
function seedClipCardCycle(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const youtube = (project.gameTools || []).find(t => t.type === 'youtube' && t.enabled);
  if (!youtube) return project;
  const isClipCardSequence = (c: ProjectEvent): boolean => c.action === 'sequence' && !c.sequenceOnly && norm(c.label || '') === 'clip card';
  if (!(project.controls || []).some(isClipCardSequence)) return project;
  let controls = [...(project.controls || [])];
  let changed = false;
  // The three hidden step controls, reused by action exactly as the
  // editor and the repair do; minted sequenceOnly if missing.
  const workingForButtons: Project = { ...project, controls };
  const stepDefs = [
    { action: YOUTUBE_CLIP_CARD_DISPLAY_ACTION, label: 'Show Clip Card', detail: 'Display the staged Clip Card on the overlay and play it.' },
    { action: YOUTUBE_CLIP_CARD_HIDE_ACTION, label: 'Hide Clip Card', detail: 'Hide the Clip Card from the overlay and restore the background.' },
  ] as const;
  const stepButtons: ProjectEvent[] = stepDefs.map(def => {
    let button = controls.find(c => c.action === def.action);
    if (!button) {
      button = {
        ...assignControlAction(workingForButtons, { id: crypto.randomUUID(), label: def.label, action: '', detail: '', sequenceOnly: true }, def.action),
        detail: def.detail,
      };
      controls = [...controls, button];
      changed = true;
    }
    return button;
  });
  // The ONE "Clip Card" cycle: 2 steps, display (and play) → hide,
  // one press per step. Any sequence called "Clip Card" is rewritten
  // to this shape in place (same id, so dashboard references
  // survive). Other sequences are untouched — the Drop button is
  // a single asset.show control, and Play Opener is its own
  // sequence. The hide step reuses the old hide step's id when the
  // old chain had one (a three-step chain healed to two), so the
  // step keeps its identity across the migration.
  const chainOk = (seq: ProjectEvent): boolean => {
    const chain = seq.chain || [];
    return seq.buttonMode === 'chain' && seq.sequenceMode === 'per-press'
      && (seq.toolIds || []).length === 0
      && chain.length === 2
      && chain.every((step, i) => step?.kind === 'control' && step?.refId === stepButtons[i].id);
  };
  const canonicalChain = (oldChain: ChainStep[]): ChainStep[] => ([
    { id: oldChain[0]?.id || crypto.randomUUID(), kind: 'control', refId: stepButtons[0].id, label: 'Clip Card · Display staged card', timing: { mode: 'immediate' } },
    { id: oldChain[2]?.id || oldChain[1]?.id || crypto.randomUUID(), kind: 'control', refId: stepButtons[1].id, label: 'Clip Card · Hide card', timing: { mode: 'immediate' } },
  ]);
  controls = controls.map((c): ProjectEvent => {
    if (!isClipCardSequence(c)) return c;
    if (chainOk(c)) return c;
    changed = true;
    return { ...c, buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [], chain: canonicalChain(c.chain || []) };
  });
  if (!changed) return project;
  return { ...project, controls };
}

/** The three clip-category lists for Yippee Ki Yay, as pools with
 *  dashboard draw controls (Jessica, 2026-12-17/18): Movies (100
 *  titles), TV Theme Songs (100 shows), and Name That Artist (100
 *  songs), all 2000-2024 — the lists Jessica supplied herself after
 *  smoothent1 could not upload them before Jewel went offline.
 *
 *  Before this seed, the three clip categories had NO draw at all:
 *  the live project held Trivia (200), Pick Five (298) and Would
 *  You Rather (25 images) — 723 cards — but no pool and no draw
 *  control for Movie Clip, TV Theme Songs or Name That Artist, so
 *  the host had nothing to draw from when the wheel landed on 3, 4
 *  or 6 (confirmed live 2026-12-17 23:38 CST).
 *
 *  What is seeded, per list: a `card-list` tool holding the 100
 *  titles as cards, and a `random-picker` tool pointed at it with
 *  `dashboardOnly: true`. The picker draws at random, no repeats
 *  within the session (the random picker + no repeats rule), and
 *  the drawn title shows ONLY on the dashboard for the host — the
 *  picker draws with the new 'draw-private' action (lib/
 *  question-cards), which keeps the card cleared and never sets
 *  frameDrawn, so the overlay render gate never sees it and the
 *  title can never reach the audience. The host reads the title
 *  in the picker's "Private current pick (dashboard only)" panel,
 *  searches YouTube for it, stages the clip on the Clip Card, and
 *  the Clip Card button calls the staged card to the overlay.
 *
 *  The wheel is NOT changed: the six slots stay exactly as they
 *  are. The wheel landing on a category allows the draw — the host
 *  sees which category landed and presses that list's Draw button
 *  — exactly as the Trivia, Pick Five and Would You Rather buttons
 *  already work. No sequence controls are minted for these lists:
 *  the draw control is the picker's own panel button on the
 *  dashboard (staging review and the published host dashboard both
 *  render PickerHostPanel for an enabled random-picker with
 *  inOverlayBuild), so nothing is added to the host's remote.
 *
 *  Gated on the Yippee project only, like the other seeds.
 *  Idempotent: a second run finds the three lists and pickers
 *  already in place with the canonical content and returns the
 *  same project reference. A list that drifted from Jessica's
 *  locked 100 titles is repaired back to them — the lists are her
 *  content, and a drifted list breaks the "100 titles" spec. Card
 *  ids are deterministic (prefix + index), so a title's used[]
 *  history survives re-heals. */
const YIPPEE_CLIP_LISTS: { listName: string; pickerName: string; idPrefix: string; titles: string[] }[] = [
  { listName: 'Movies (100)', pickerName: 'Movie Clip', idPrefix: 'movies', titles: YIPPEE_MOVIE_TITLES },
  { listName: 'TV Theme Songs (100)', pickerName: 'TV Theme Songs', idPrefix: 'tv-theme-songs', titles: YIPPEE_TV_THEME_SONGS },
  { listName: 'Name That Artist (100)', pickerName: 'Name That Artist', idPrefix: 'name-that-artist', titles: YIPPEE_NAME_THAT_ARTIST_SONGS },
];
function seedYippeeClipLists(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  let gameTools = project.gameTools || [];
  let changed = false;
  for (const spec of YIPPEE_CLIP_LISTS) {
    const canonicalCards = spec.titles.map((text, index) => ({ id: `${spec.idPrefix}-${String(index + 1).padStart(3, '0')}`, text, design: {} }));
    // 1. The card list: reuse a list of the same name, repairing
    // drifted content back to the canonical 100; mint it when none
    // exists. A reused list keeps its id, so a picker already
    // pointed at it stays pointed.
    let list = gameTools.find(t => t.type === 'card-list' && norm(t.name) === norm(spec.listName));
    if (list) {
      const saved = Array.isArray((list.config || {}).cards) ? (list.config as { cards: unknown[] }).cards : [];
      const savedTexts = saved.map((c) => (c && typeof c === 'object' ? String((c as { text?: unknown }).text || '') : ''));
      const sameContent = savedTexts.length === canonicalCards.length && savedTexts.every((text, i) => text === canonicalCards[i].text);
      const savedIds = saved.map((c) => (c && typeof c === 'object' ? String((c as { id?: unknown }).id || '') : ''));
      const sameIds = savedIds.every((id, i) => id === canonicalCards[i].id);
      if (!sameContent || !sameIds || list.enabled !== true || list.inToolbox !== true) {
        list = { ...list, enabled: true, inToolbox: true, config: { ...list.config, cards: canonicalCards } };
        gameTools = gameTools.map(t => t.id === list!.id ? list! : t);
        changed = true;
      }
    } else {
      list = { id: 'list-' + crypto.randomUUID(), type: 'card-list', name: spec.listName, enabled: true, inToolbox: true, inOverlayBuild: false, config: { cards: canonicalCards } };
      gameTools = [...gameTools, list];
      changed = true;
    }
    const listId = list.id;
    // 2. The picker: reuse a picker of the same name, repairing its
    // wiring (source, list, dashboard-only, flags); mint it when
    // none exists. It is NOT given a sequence control — its draw
    // button lives in its own dashboard panel.
    let picker = gameTools.find(t => t.type === 'random-picker' && norm(t.name) === norm(spec.pickerName));
    const wantConfig = { ...(picker?.config || {}), source: 'cards', listId, dashboardOnly: true };
    if (picker) {
      const cfg = picker.config || {};
      if (cfg.source !== 'cards' || cfg.listId !== listId || cfg.dashboardOnly !== true || picker.enabled !== true || picker.inToolbox !== true || picker.inOverlayBuild !== true) {
        picker = { ...picker, enabled: true, inToolbox: true, inOverlayBuild: true, config: wantConfig };
        gameTools = gameTools.map(t => t.id === picker!.id ? picker! : t);
        changed = true;
      }
    } else {
      picker = { id: 'picker-' + crypto.randomUUID(), type: 'random-picker', name: spec.pickerName, enabled: true, inToolbox: true, inOverlayBuild: true, config: wantConfig };
      gameTools = [...gameTools, picker];
      changed = true;
    }
  }
  // 3. Frame the pickers like every other random picker: the Trivia
  // seed's 1b step frames every card tool missing a backgroundKey,
  // and it runs BEFORE this seed in the heal — so a picker minted
  // here without the frame design would be framed on the NEXT heal
  // instead, and the heal would not be idempotent (a healed
  // project must heal to the same reference). A creator-chosen key
  // is never overwritten; without the frame asset in the project
  // there is nothing to fill from, and a later heal frames them
  // once the frame lands. The designs are inert for these pickers
  // — a dashboard-only draw never renders a card — but they keep
  // the pickers consistent with every other picker in the project.
  const frameKey = questionCardFrameKey({ ...project, gameTools });
  if (frameKey) {
    const framed = withQuestionCardFrameIfMissing({ ...project, gameTools }, frameKey);
    if (framed.count > 0) { gameTools = framed.project.gameTools; changed = true; }
  }
  if (!changed) return project;
  return { ...project, gameTools };
}

/** The three extra dashboard buttons smoothent1 added to Yippee Ki
 *  Yay while the fixes were landing (Jessica, 2026-12-18): "Yippee
 *  Ki Yay Frame", "Hide yippee-ki-yay-youtube-frame.png", and
 *  "Remove Pick Five Card". They break what the fixes just fixed,
 *  and two of them are wrong on their face — a frame is an ITEM,
 *  not a button (Jessica, 2026-12-18 16:03 CST: "the frames are
 *  things theirselves they don't get buttons they are items buttons
 *  control what items do"). The frame IS the card (the 1920x1080
 *  Yippee Ki Yay frame); it just exists as one item, and buttons
 *  control what it does — the frame itself never gets a button
 *  named after it. "Hide yippee-ki-yay-youtube-frame.png" is a
 *  button named after the frame asset file itself.
 *
 *  Matched by EXACT normalized label only, so the locked "Yippee
 *  Ki Yay" clip button (press 1 play, press 2 remove — verified
 *  working 2026-12-17), Show/Hide Timer, Start/Stop Timer, and
 *  the scoreboard immunity controls are never touched by this
 *  removal: "yippee ki yay" is not "yippee ki yay frame". A
 *  control with any other label is never removed — never a guess.
 *
 *  Runs FIRST in the heal, before repairSequenceTargets, so a
 *  cycle step that pointed at a removed button (e.g. a Pick Five
 *  hide step) is re-pointed by the repair to the proper action's
 *  button — the locked Pick Five toggle — instead of dangling.
 *  A button the repair recreates for such a step is sequenceOnly
 *  (hidden), never a dashboard button, so the three stay gone from
 *  the dashboard. Gated on the Yippee project only, like the other
 *  seeds. Idempotent: a second run finds none of the three labels
 *  and returns the same project reference. */
const YIPPEE_EXTRA_BUTTON_LABELS = new Set([
  'yippee ki yay frame',
  'hide yippee ki yay youtube frame png',
  'remove pick five card',
]);

function removeYippeeExtraButtons(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = project.controls || [];
  if (!controls.some(c => YIPPEE_EXTRA_BUTTON_LABELS.has(norm(c.label || '')))) return project;
  return { ...project, controls: controls.filter(c => !YIPPEE_EXTRA_BUTTON_LABELS.has(norm(c.label || ''))) };
}

/** Remove the "YouTube" dashboard button from Yippee Ki Yay
 *  (Jessica, 2026-12-19 19:07–19:09 CST): "we dont need a button
 *  to pull up the youtube search if we can just scroll down to the
 *  youtube search." The button's only job is opening YouTube
 *  search — it never shows a clip by itself (the locked clip-card
 *  workflow: the "YouTube" live-control button only opens YouTube
 *  search) — and the search panel is already on the dashboard
 *  further down (the "Private YouTube tool" section, rendered
 *  from the enabled youtube tool, not from the button), so the
 *  host just scrolls down to it. The button comes out; the search
 *  stays, and the youtube tool itself is never touched.
 *
 *  Matched by ACTION, not label: a visible control whose action
 *  is `tool.<id>` where the tool with that id is type 'youtube'.
 *  The label varies ('Open YouTube search', 'Open YouTube',
 *  'Open YouTube Clip') and the action is what the button does,
 *  so the action match catches every variant and never touches
 *  another button — the "Clip Card" button is a sequence control,
 *  the Drop button is asset.show, Play Opener is a sequence.
 *  Only VISIBLE controls: a hidden (sequenceOnly) one is an
 *  internal step target and stays. Gated on the Yippee project
 *  only, like the other seeds. Runs FIRST in the heal, next to
 *  removeYippeeExtraButtons, so a cycle step that pointed at the
 *  removed button is re-pointed by the repair below. Idempotent:
 *  a second run finds no such control and returns the same
 *  project reference. */
function removeYippeeYoutubeSearchButton(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = project.controls || [];
  const youtubeIds = new Set((project.gameTools || []).filter(t => t.type === 'youtube').map(t => t.id));
  const isSearchButton = (c: ProjectEvent): boolean =>
    !c.sequenceOnly && /^tool\.(.+)$/.test(c.action || '') && youtubeIds.has((c.action || '').replace(/^tool\./, ''));
  if (!controls.some(isSearchButton)) return project;
  return { ...project, controls: controls.filter(c => !isSearchButton(c)) };
}

/** Rename the "Game Start" button to "Play Opener" in the Yippee Ki
 *  Yay document (Jessica, 2026-12-19 17:22–17:25 CST): "Game Start"
 *  is misleading — it makes the host believe the button runs the
 *  game, and it doesn't. The button plays the opening sequence
 *  only. The control is NOT deleted: its chain IS the opening
 *  sequence (PR #278) — the countdown clip plays full-screen once,
 *  then the music clip plays, then the countdown hides — so the
 *  button must exist, under its true name. Only the visible label
 *  changes: the button keeps its id, its sequence action, its
 *  one-press ("all") mode, its detail and its chain steps. It also
 *  gets titleOnly (Jessica, 2026-12-19 17:26 CST): the dashboard
 *  shows the title only, no description text under it. Matched by
 *  EXACT normalized label only, on the visible sequence control: a
 *  hidden (sequenceOnly) one is an internal step target and stays.
 *  Gated on the Yippee project only, like
 *  removeYippeeExtraButtons. Runs in the heal before
 *  repairSequenceTargets, so a dangling opening step is still
 *  repaired (or reported) by the repair instead of the button
 *  vanishing with it. Idempotent: a second run finds the "Play
 *  Opener" label already there (and titleOnly already set) and
 *  returns the same project reference. */
const PLAY_OPENER_LABEL = 'Play Opener';
function renameYippeeGameStartButton(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = project.controls || [];
  const needsRename = controls.some(c => !c.sequenceOnly && c.action === 'sequence' && norm(c.label || '') === 'game start');
  const needsFlag = controls.some(c => !c.sequenceOnly && c.action === 'sequence' && norm(c.label || '') === 'play opener' && !c.titleOnly);
  if (!needsRename && !needsFlag) return project;
  return { ...project, controls: controls.map(c => {
    if (c.sequenceOnly || c.action !== 'sequence') return c;
    if (norm(c.label || '') === 'game start') return { ...c, label: PLAY_OPENER_LABEL, titleOnly: true };
    if (norm(c.label || '') === 'play opener' && !c.titleOnly) return { ...c, titleOnly: true };
    return c;
  }) };
}

/** Rename the YouTube Clip Card's dashboard button (Jessica,
 *  2026-12-18 23:23 CST): the card's one permanent control button
 *  was labeled "Yippee Ki Yay" — the project's name, not the card's
 *  — so nobody could tell which button runs the clip card. It is
 *  now "Clip Card", the card's own name, so there is no confusion.
 *  Only the visible label changes: the button keeps its id, its
 *  sequence action, its press cycle (show paused → play → hide),
 *  its detail and its chain steps, and it stays tied to the card
 *  id (youtube-clip-card-1), never to one video. The "YouTube"
 *  button (which only opens YouTube search) is never touched.
 *
 *  The label lives in the project document, not in code: the
 *  dashboards render control.label (lib/game-tools controlLabel),
 *  and the clip card's own panel button already says "Show Clip
 *  Card" / "Play Clip" / "Hide Clip Card". So the rename happens
 *  here, in the heal, on the document AND its published snapshot —
 *  the same pattern as the PR #300 removal and the PR #301 timer
 *  relabel — and the next load/save writes the renamed label back.
 *
 *  Matched by EXACT normalized label only, on a visible sequence
 *  control: "yippee ki yay" is the clip button, "yippee ki yay
 *  frame" was one of smoothent1's extra buttons and is never
 *  renamed, and no other control carries the project's name as
 *  its label. A hidden (sequenceOnly) control with that label is
 *  an internal step target, never a dashboard button, and is left
 *  alone. Gated on the Yippee project only, like the other seeds.
 *  Idempotent: a second run finds the button already labeled
 *  "Clip Card" and returns the same project reference. */
const CLIP_CARD_BUTTON_LABEL = 'Clip Card';

function renameYippeeClipCardButton(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = project.controls || [];
  const isClipButton = (c: ProjectEvent): boolean =>
    !c.sequenceOnly && c.action === 'sequence' && norm(c.label || '') === 'yippee ki yay';
  if (!controls.some(isClipButton)) return project;
  return { ...project, controls: controls.map(c => (isClipButton(c) ? { ...c, label: CLIP_CARD_BUTTON_LABEL } : c)) };
}

/** The Yippee Ki Yay timer buttons (Jessica, 2026-12-18 16:05–
 *  16:10 CST): the timer button does ONLY start and pause — press
 *  once to start, press again while running to pause, and press
 *  again after it hits zero to restart from the chosen value. It
 *  does NOT loop, and it can NOT be removed from the question card
 *  — it lives on the card, glued to the dynamite, permanently.
 *  The card's button does NOT control the timer — it just lets the
 *  host determine the value. So:
 *
 *  - the separate Show/Hide Timer button comes OUT: Show/Hide is
 *    handled by the card itself — when the question card shows,
 *    the timer shows (it lives on the card); when the card hides,
 *    the timer hides (components/RuntimeActionLayers ToolRun
 *    renders a countdown only while a card is showing). A Reset
 *    button comes out too: there is ONE timer button. The live
 *    document's Show/Hide Timer button is a SEQUENCE (cycle)
 *    control Jewel minted, not a direct timer.show control —
 *    the action match above never sees it, so it comes out by
 *    EXACT normalized label instead (visible controls only).
 *    The Start/Stop Timer sequence comes out too (Step 4): PR
 *    #309 repurposed it as a retiming button ("Change Timer
 *    Value", cycling 5/10/15/20/30) — but the picker already
 *    sets the value directly, so the host does not need both
 *    (Jessica, 2026-12-19 19:07 CST: keep the picker, remove
 *    the button). The retiming button is gone; the picker is
 *    the only way to set the value.
 *  - the ONE remaining timer button is the start/pause toggle,
 *    relabeled "Start / Pause Timer" — the old "Start/Stop Timer"
 *    label says "stop", which it never does.
 *  - five hidden value buttons are minted, one per choice the
 *    host may pick (5/10/15/20/30 seconds, lib/timer-controls
 *    TIMER_VALUE_CHOICES): `timer.set.<toolId>.<seconds>`. They
 *    are sequenceOnly — they never render as dashboard buttons.
 *    The dashboard renders them as ONE picker (components/
 *    TimerValuePicker), shown only while a question card is on
 *    the overlay. One timer, one settable value — never a
 *    separate clock per value.
 *  - exactly ONE visible toggle in the whole document, for THE
 *    timer (lib/timer-controls singleTimerTool): the document
 *    still files a second enabled countdown tool (the Trivia
 *    Timer Jewel "removed" in Step 6a), so one toggle per tool
 *    showed TWO "Start / Pause Timer" buttons with two different
 *    values on the dashboard (staging test, 2026-12-18). The
 *    second tool keeps no toggle and no value buttons — it has
 *    no button and no picker, so it cannot show a second value.
 *
 *  Gated on the Yippee project only, like the other seeds, and
 *  keyed on the timer ACTIONS, not on a guessed tool id — the
 *  live document's buttons are what they are, and the heal fixes
 *  the document as it stands. Only VISIBLE (non-sequenceOnly)
 *  show/hide/reset buttons are removed: a hidden one is an
 *  internal step target of a sequence, and removing it would
 *  dangle the step the repair below re-points — the repair would
 *  just recreate it, and the heal would never settle. Runs FIRST
 *  in the heal, next to removeYippeeExtraButtons, so a cycle step
 *  that pointed at a removed button is re-pointed by the repair
 *  to the proper action's button. Idempotent: a second run finds
 *  no visible show/hide/reset button, one correctly labeled
 *  toggle, and all five value buttons already in place, and
 *  returns the same project reference. */
const TIMER_VALUE_CHOICES = [5, 10, 15, 20, 30];
const TIMER_TOGGLE_LABEL = 'Start / Pause Timer';
const TIMER_TOGGLE_DETAIL = 'Start the timer; press again to pause. Press again after it hits zero to restart from the chosen value.';
const SEQUENCE_SHOW_HIDE_TIMER_LABELS = new Set(['show hide timer']);
// A retiming button is a visible sequence control labeled
// "Change Timer Value" — or the old "Start/Stop Timer" sequence
// PR #309 repurposed as that button. Both labels mean the same
// button; both come out (Jessica, 2026-12-19 19:07 CST: the
// picker sets the value, the button goes). The start/pause
// toggle is action timer.toggle.<toolId>, never a sequence, so
// it is never matched here.
const SEQUENCE_RETIMING_LABELS = new Set(['change timer value', 'start stop timer']);

function seedYippeeTimerControls(project: Project): Project {
  if (project.id !== YIPPEE_PROJECT_ID) return project;
  const controls = [...(project.controls || [])];
  const tools = (project.gameTools || []).filter(t => t.type === 'countdown' && t.enabled);
  let changed = false;
  // 1. The visible show/hide/reset buttons come out. The toggle
  // is the only timer button on the dashboard.
  for (let i = controls.length - 1; i >= 0; i--) {
    const action = controls[i].action || '';
    if (controls[i].sequenceOnly) continue;
    if (/^timer\.(show|hide|reset)\..+$/.test(action)) {
      controls.splice(i, 1);
      changed = true;
    }
  }
  // 1b. The live document's Show/Hide Timer button is a SEQUENCE
  // (cycle) control Jewel minted in the PR #286 era — not the
  // direct timer.show control Step 1 matches — so the cleanup
  // above never sees it, and the dashboard showed three timer
  // buttons (live check, 2026-12-19 16:49 CST). Matched by EXACT
  // normalized label only, on visible controls: a hidden
  // (sequenceOnly) one is an internal step target and stays. Its
  // show/hide function is the card's own — when the question card
  // shows, the timer shows; when the card hides, the timer hides
  // — so the button comes out. (The Start/Stop Timer sequence is
  // NOT removed here: Step 4 takes it out with the retiming
  // button.) A cycle step that pointed at this button is
  // re-pointed by repairSequenceTargets below (a step whose
  // target is a sequence control already counts as missing), so
  // the removal cannot dangle a step.
  for (let i = controls.length - 1; i >= 0; i--) {
    if (controls[i].sequenceOnly) continue;
    if (controls[i].action !== 'sequence') continue;
    if (SEQUENCE_SHOW_HIDE_TIMER_LABELS.has(norm(controls[i].label || ''))) {
      controls.splice(i, 1);
      changed = true;
    }
  }
  // 2. One visible start/pause toggle for THE timer (see 2b) —
  // and none for any other countdown tool. Extra visible toggles
  // for the same tool are duplicates of the same button and come
  // out; a hidden (sequenceOnly) toggle is an internal step
  // target and stays. A timer with no button at all still gets
  // its single button — but only THE timer is ever minted one:
  // minting for every enabled countdown tool and then taking the
  // extras out again in 2b would never settle, and the heal
  // would change the document on every run.
  const toolIds = new Set<string>(tools.map(t => t.id));
  for (const control of controls) {
    const match = /^timer\.toggle\.(.+)$/.exec(control.action || '');
    if (match) toolIds.add(match[1]);
  }
  for (const toolId of toolIds) {
    const toggles = controls.filter(c => c.action === `timer.toggle.${toolId}`);
    const visible = toggles.filter(c => !c.sequenceOnly);
    if (visible.length > 1) {
      const keep = visible[0];
      for (const extra of visible.slice(1)) {
        controls.splice(controls.indexOf(extra), 1);
        changed = true;
      }
      if (keep.label !== TIMER_TOGGLE_LABEL || keep.detail !== TIMER_TOGGLE_DETAIL) {
        controls[controls.indexOf(keep)] = { ...keep, label: TIMER_TOGGLE_LABEL, detail: TIMER_TOGGLE_DETAIL };
        changed = true;
      }
    } else if (visible.length === 1) {
      const keep = visible[0];
      if (keep.label !== TIMER_TOGGLE_LABEL || keep.detail !== TIMER_TOGGLE_DETAIL) {
        controls[controls.indexOf(keep)] = { ...keep, label: TIMER_TOGGLE_LABEL, detail: TIMER_TOGGLE_DETAIL };
        changed = true;
      }
    }
  }
  // THE timer (lib/timer-controls singleTimerTool — the tool the
  // host's timer buttons already point at, most toggle + value
  // controls, tie-break first in gameTools order), chosen here
  // from the working controls so the mint below and the 2b
  // removal agree on the same tool.
  const theTimer = singleTimerTool({ ...project, controls });
  for (const toolId of toolIds) {
    const visible = controls.filter(c => c.action === `timer.toggle.${toolId}` && !c.sequenceOnly);
    if (visible.length) continue;
    if (!tools.some(t => t.id === toolId)) continue;
    if (theTimer && toolId !== theTimer.id) continue;
    if (!theTimer && controls.some(c => !c.sequenceOnly && /^timer\.toggle\..+$/.test(c.action || ''))) continue;
    const tool = tools.find(t => t.id === toolId)!;
    const minted: ProjectEvent = {
      ...assignControlAction(project, { id: crypto.randomUUID(), label: TIMER_TOGGLE_LABEL, action: '', detail: TIMER_TOGGLE_DETAIL, sequenceOnly: false }, `timer.toggle.${toolId}`),
      label: TIMER_TOGGLE_LABEL,
      detail: TIMER_TOGGLE_DETAIL,
    };
    controls.push(minted);
    changed = true;
  }
  // 2b. Exactly ONE visible toggle in the whole document
  // (Jessica, 2026-12-18: one timer, one button). The dedupe
  // above leaves one toggle per countdown tool — but the Yippee
  // document still files a second enabled countdown tool (the
  // Trivia Timer Jewel "removed" in Step 6a), so the staging
  // test showed TWO "Start / Pause Timer" buttons, one per tool,
  // each with its own value. Keep only the toggle for THE timer
  // and take the other visible toggles out; a toggle for a tool
  // that is not an enabled countdown does nothing when pressed
  // and comes out too when another toggle remains. Hidden
  // (sequenceOnly) toggles are internal step targets and stay.
  // With no enabled countdown tool at all, keep the first
  // visible toggle so the button the host has been pressing
  // survives.
  if (theTimer) {
    for (let i = controls.length - 1; i >= 0; i--) {
      const match = /^timer\.toggle\.(.+)$/.exec(controls[i].action || '');
      if (!match || controls[i].sequenceOnly) continue;
      if (match[1] !== theTimer.id) { controls.splice(i, 1); changed = true; }
    }
  } else {
    const visible = controls.filter(c => !c.sequenceOnly && /^timer\.toggle\..+$/.test(c.action || ''));
    for (const extra of visible.slice(1)) { controls.splice(controls.indexOf(extra), 1); changed = true; }
  }
  // The surviving start/pause toggle shows its title only
  // (Jessica, 2026-12-19 17:26 CST): the dashboard button needs
  // no description text under it. The detail stays on the
  // control — the builder's edit panel still reads it — the
  // dashboards just don't print it.
  {
    const toggle = theTimer
      ? controls.find(c => !c.sequenceOnly && c.action === `timer.toggle.${theTimer.id}`)
      : controls.find(c => !c.sequenceOnly && /^timer\.toggle\..+$/.test(c.action || ''));
    if (toggle && !toggle.titleOnly) {
      controls[controls.indexOf(toggle)] = { ...toggle, titleOnly: true };
      changed = true;
    }
  }
  // 3. The five value buttons, hidden, one per choice — for THE
  // timer only. Value buttons for any other tool belong to a
  // timer with no button and no picker: they come out, so no
  // second value can ever show on a dashboard. Reused by action
  // when already there, never duplicated.
  for (const tool of tools) {
    if (theTimer && tool.id !== theTimer.id) {
      for (let i = controls.length - 1; i >= 0; i--) {
        if ((controls[i].action || '').startsWith(`timer.set.${tool.id}.`)) { controls.splice(i, 1); changed = true; }
      }
      continue;
    }
    for (const seconds of TIMER_VALUE_CHOICES) {
      const action = `timer.set.${tool.id}.${seconds}`;
      const existing = controls.find(c => c.action === action);
      if (existing) {
        if (!existing.sequenceOnly || existing.label !== `Timer ${seconds} seconds` || existing.detail !== `Set the timer to ${seconds} seconds. The timer button starts and pauses it.`) {
          controls[controls.indexOf(existing)] = { ...existing, sequenceOnly: true, label: `Timer ${seconds} seconds`, detail: `Set the timer to ${seconds} seconds. The timer button starts and pauses it.` };
          changed = true;
        }
        continue;
      }
      const minted: ProjectEvent = {
        ...assignControlAction(project, { id: crypto.randomUUID(), label: `Timer ${seconds} seconds`, action: '', detail: `Set the timer to ${seconds} seconds. The timer button starts and pauses it.`, sequenceOnly: true }, action),
        label: `Timer ${seconds} seconds`,
        detail: `Set the timer to ${seconds} seconds. The timer button starts and pauses it.`,
      };
      controls.push(minted);
      changed = true;
    }
  }
  // 3b. The Question/Clip toggle (Jessica, 2026-12-20): two hidden
  // controls, one per spot, for THE timer only — the picker renders
  // them as the toggle above the value buttons. Reused by action
  // when already there, never duplicated; controls for any other
  // timer come out, so no second spot can ever show on a dashboard.
  for (const tool of tools) {
    if (theTimer && tool.id !== theTimer.id) {
      for (let i = controls.length - 1; i >= 0; i--) {
        if ((controls[i].action || '').startsWith(`timer.target.${tool.id}.`)) { controls.splice(i, 1); changed = true; }
      }
      continue;
    }
    for (const target of ['question', 'clip'] as const) {
      const action = `timer.target.${tool.id}.${target}`;
      const label = `Timer on ${target === 'question' ? 'Question card' : 'Clip card'}`;
      const detail = `Show the timer video on the ${target === 'question' ? 'question card dynamite' : 'clip card timer screen'}.`;
      const existing = controls.find(c => c.action === action);
      if (existing) {
        if (!existing.sequenceOnly || existing.label !== label || existing.detail !== detail) {
          controls[controls.indexOf(existing)] = { ...existing, sequenceOnly: true, label, detail };
          changed = true;
        }
        continue;
      }
      const minted: ProjectEvent = {
        ...assignControlAction(project, { id: crypto.randomUUID(), label, action: '', detail, sequenceOnly: true }, action),
        label,
        detail,
      };
      controls.push(minted);
      changed = true;
    }
  }
  // 4. The retiming button is OUT (Jessica, 2026-12-19 19:07
  // CST): the "Change Timer Value" button and the "Timer value"
  // picker both change the timer's value, and the host does not
  // need both — keep the picker, remove the button. The old
  // "Start/Stop Timer" sequence PR #309 repurposed as that
  // button comes out with it (it IS the retiming button, under
  // its old label). Matched by EXACT normalized label only, on
  // visible sequence controls: a hidden (sequenceOnly) one is
  // an internal step target and stays. A cycle step that
  // pointed at this button is re-pointed by repairSequenceTargets
  // below (a step whose target is a sequence control already
  // counts as missing), so the removal cannot dangle a step.
  // The five hidden timer.set controls Step 3 minted stay —
  // the picker renders them, and it is now the only way to set
  // the value. Nothing is minted here: a healed document has no
  // retiming button at all.
  for (let i = controls.length - 1; i >= 0; i--) {
    if (controls[i].sequenceOnly) continue;
    if (controls[i].action !== 'sequence') continue;
    if (SEQUENCE_RETIMING_LABELS.has(norm(controls[i].label || ''))) {
      controls.splice(i, 1);
      changed = true;
    }
  }
  if (!changed) return project;
  return { ...project, controls };
}

/** Unhide a saved Yippee scoreboard state that already holds marks
 *  (Jessica, 2026-12-20): a strike or immunity pressed before the
 *  score/immunity presses could unhide the board saved its counts
 *  with the board still hidden, so the marks never showed. A saved
 *  state with any strikes or immunities is unhidden here (cleared
 *  false, the board's name as its text), keeping its counts, used
 *  history and everything else. A state with no marks stays hidden,
 *  and a question card's state is never touched — only the
 *  scoreboard. Returns the same project reference when nothing
 *  changes. */
function unhideScoredScoreboardState(project: Project): Project {
  if (!project || project.id !== YIPPEE_PROJECT_ID) return project;
  const states = project.cardPreviewStates;
  if (!states || typeof states !== 'object') return project;
  const board = (project.gameTools || []).find(t => t.type === 'scoreboard' && t.enabled);
  if (!board) return project;
  const state = states[board.id];
  if (!state || typeof state !== 'object') return project;
  if (!state.cleared && state.blankText) return project;
  const hasMarks = Object.values(state.scores || {}).some(v => typeof v === 'number' && v > 0)
    || Object.values(state.immunities || {}).some(v => typeof v === 'number' && v > 0);
  if (!hasMarks) return project;
  return { ...project, cardPreviewStates: { ...states, [board.id]: { ...state, cleared: false, blankText: board.name } } };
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

/** Copy draft assets the published snapshot references into the
 *  snapshot, so the snapshot stays playable on its own.
 *
 *  Publish is the only write that copies the draft's assets into
 *  the snapshot (app/project/[id]/page.tsx publish), so a clip
 *  uploaded to the Library after the last publish never reached
 *  the live game: the snapshot's tools named it, but the snapshot
 *  carried no asset for it. Worse, healing that stale snapshot
 *  then "repaired" the sound-board pads' storage keys down to bare
 *  file names (see lib/yippee-sound-board convergedPads), so the
 *  live Yippee Ki Yay dashboard showed "Missing sound" for all 17
 *  pads and the overlay engine found no audio element to play —
 *  even though the draft held the real mp3 files all along.
 *  Additive only: nothing already in the snapshot is removed or
 *  replaced, and only assets the snapshot's tools, compositions or
 *  controls reference are copied — never the whole draft library.
 *  Returns the same snapshot reference when nothing is missing. */
function syncSnapshotAssets(draft: Project, snapshot: Project): Project {
  const draftAssets = draft.assets || [];
  if (!draftAssets.length) return snapshot;
  const snapshotAssets = snapshot.assets || [];
  const have = new Set(snapshotAssets.map(a => a.storageKey || a.name));
  const referenced = JSON.stringify({ gameTools: snapshot.gameTools, compositions: snapshot.compositions, controls: snapshot.controls });
  const missing = draftAssets.filter(asset => {
    const key = asset.storageKey || asset.name;
    if (!key || have.has(key)) return false;
    return assetIsReferenced(referenced, asset);
  });
  if (!missing.length) return snapshot;
  return { ...snapshot, assets: [...snapshotAssets, ...missing] };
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
  healed = removeYippeeExtraButtons(healed);
  healed = removeYippeeYoutubeSearchButton(healed);
  healed = renameYippeeGameStartButton(healed);
  healed = renameYippeeClipCardButton(healed);
  healed = seedYippeeTimerControls(healed);
  healed = seedTriviaQuestionCardCycle(healed);
  healed = seedPickFiveCycle(healed);
  healed = seedWheelCycle(healed);
  healed = seedWyrCycle(healed);
  healed = seedClipCardCycle(healed);
  healed = seedYippeeClipLists(healed);
  healed = repairYippeeDrawTargetRenderGate(healed);
  healed = stampPickFiveEntryCardDesigns(healed);
  const { project: repaired } = repairSequenceTargets(healed);
  healed = repaired;
  healed = repairCycleSequenceModes(healed);
  healed = repairWheelSegments(healed);
  healed = repairWheelStyle(healed);
  healed = scrubBlankCardStates(healed);
  healed = unhideScoredScoreboardState(healed);
  healed = seedBackgroundOnly(healed);
  healed = seedBackgroundMute(healed);
  healed = seedYippeeClipCard(healed);
  healed = seedYippeeSoundBoard(healed);
  healed = seedYippeeScoreboard(healed);
  healed = seedYippeeDropButton(healed);
  healed = seedYippeeBackground(healed);
  if (healed.publishedSnapshot && typeof healed.publishedSnapshot === 'object') {
    const snapshot = healed.publishedSnapshot as Project;
    let healedSnapshot = snapshot;
    healedSnapshot = removeYippeeExtraButtons(healedSnapshot);
    healedSnapshot = removeYippeeYoutubeSearchButton(healedSnapshot);
    healedSnapshot = renameYippeeGameStartButton(healedSnapshot);
    healedSnapshot = renameYippeeClipCardButton(healedSnapshot);
    healedSnapshot = seedYippeeTimerControls(healedSnapshot);
    healedSnapshot = seedTriviaQuestionCardCycle(healedSnapshot);
    healedSnapshot = seedPickFiveCycle(healedSnapshot);
    healedSnapshot = seedWheelCycle(healedSnapshot);
    healedSnapshot = seedWyrCycle(healedSnapshot);
    healedSnapshot = seedClipCardCycle(healedSnapshot);
    healedSnapshot = seedYippeeClipLists(healedSnapshot);
    healedSnapshot = repairYippeeDrawTargetRenderGate(healedSnapshot);
    healedSnapshot = stampPickFiveEntryCardDesigns(healedSnapshot);
    const { project: repairedSnapshot } = repairSequenceTargets(healedSnapshot);
    healedSnapshot = repairedSnapshot;
    healedSnapshot = repairCycleSequenceModes(healedSnapshot);
    healedSnapshot = repairWheelSegments(healedSnapshot);
    healedSnapshot = repairWheelStyle(healedSnapshot);
    healedSnapshot = scrubBlankCardStates(healedSnapshot);
    healedSnapshot = unhideScoredScoreboardState(healedSnapshot);
    healedSnapshot = seedBackgroundOnly(healedSnapshot);
    healedSnapshot = seedBackgroundMute(healedSnapshot);
    healedSnapshot = seedYippeeClipCard(healedSnapshot);
    healedSnapshot = seedYippeeSoundBoard(healedSnapshot);
    healedSnapshot = seedYippeeScoreboard(healedSnapshot);
    healedSnapshot = seedYippeeDropButton(healedSnapshot);
    healedSnapshot = seedYippeeBackground(healedSnapshot);
    // The snapshot's assets go stale the moment a clip lands in the
    // Library after publish: copy the referenced ones in from the
    // draft, then re-bind the board now the clips are there — a pad
    // whose key was degraded to a bare file name by an earlier heal
    // of the stale snapshot re-binds to its storage key.
    const syncedSnapshot = syncSnapshotAssets(healed, healedSnapshot);
    if (syncedSnapshot !== healedSnapshot) healedSnapshot = seedYippeeBackground(seedYippeeDropButton(seedYippeeSoundBoard(syncedSnapshot)));
    if (healedSnapshot !== snapshot) healed = { ...healed, publishedSnapshot: healedSnapshot };
  }
  return healed;
}
