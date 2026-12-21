// The Yippee Ki Yay sound board — 18 pads, seeded by code.
//
// Jessica locked this board (2026-12-17): 15 iconic lines she kept
// plus 2 short clips cut from the video she sent 2026-12-17 06:10
// ("we are in charge" and "and now I've got a machine gun
// ho-ho-ho"). The earlier 24-pad plan and the proposed 9
// sound-effects pads are superseded. Jessica added an 18th pad,
// "Double Jeopardy", on 2026-12-20 — it is 18 pads. The clips are
// cut and uploaded to the Library; this module is the one place
// that names them, in the manifest's order, so the board, the heal
// and the test all read the same list.
//
// The board is a SURPRISE for smoothent1: it is seeded, never
// announced — no bulletin, no message, no "surprise" wording
// anywhere, and no overlay face (there is no toggle to show it;
// the sounds play from the overlay page either way). Its dashboard
// label is the plain functional name, "Sound Board", the same label
// the "Create sound board" button (PR #276) mints.
//
// Seeding follows the Background-only pattern (lib/sequence-repair):
// the heal adds the board when Yippee has none, converges it to
// the 18 pads when it is missing any, and removes any "Show Sound
// Board" toggle button. The sound is a small area of pad buttons
// on the dashboard, always accessible — the host presses a pad and
// its sound plays on the overlay; there is no button to show the
// board's face (Jessica, 2026-12-19). A finished board whose pads
// are the locked 18 is the creator's board and stands — it is never
// duplicated. A finished board whose pads are NOT the locked 18 is
// a wrong board: the heal removes it (and its toggle) and seeds the
// canonical board in its place, so the draft can never stay stuck
// on wrong pads (2026-12-19: the draft's board carried generic
// sound-effect pads — Cuckoo, Meow, Horse Gallop — and the old
// "finished board stands" return let it stand forever).
// Gated on the Yippee project only — any other project is left
// untouched, because nothing appears on a dashboard or overlay
// until the user puts it there from the Library. Idempotent: a
// board that already has the 18 pads comes back unchanged.

import { cleanSoundPads, type SoundPad } from './sound-board';
import { originalFileName } from './published-assets';
import { YIPPEE_KI_YAY_PROJECT_ID } from './project';
import type { GameTool, Project } from './project';

/** The seeded board's stable id, so the heal never duplicates it
 *  and the live-audio state keys (lib/audio-live-server) never
 *  churn across saves. */
export const YIPPEE_SOUND_BOARD_TOOL_ID = 'yippee-sound-board';

/** The 18 pads, in the manifest's order
 *  (~/workspace/yippee-soundboard/manifest.json, entries with
 *  soundboard: true), plus the Double Jeopardy clip Jessica added
 *  2026-12-20 as the 18th pad. `file` is the clip's file name as
 *  uploaded to the Library; the seed resolves it against the
 *  project's assets (storageKey or name) at heal time. */
export const YIPPEE_SOUND_BOARD_PADS: { id: string; label: string; file: string }[] = [
  { id: 'yippee-pad-01', label: 'Yippee-ki-yay', file: 'segment-01.mp3' },
  { id: 'yippee-pad-02', label: 'Stay in your seats', file: 'segment-04.mp3' },
  { id: 'yippee-pad-03', label: "Let's rock!", file: 'segment-07.mp3' },
  { id: 'yippee-pad-04', label: 'Nice move, motorhead', file: 'segment-09.mp3' },
  { id: 'yippee-pad-05', label: 'Scream 1', file: 'segment-15.mp3' },
  { id: 'yippee-pad-06', label: 'Eat this!', file: 'segment-22.mp3' },
  { id: 'yippee-pad-07', label: "Don't shoot!", file: 'segment-23.mp3' },
  { id: 'yippee-pad-08', label: 'Officer down', file: 'segment-25.mp3' },
  { id: 'yippee-pad-09', label: 'SWAT team to the new terminal', file: 'segment-30.mp3' },
  { id: 'yippee-pad-10', label: "You're going to hell", file: 'segment-36.mp3' },
  { id: 'yippee-pad-11', label: 'ETA 90 seconds', file: 'segment-37.mp3' },
  { id: 'yippee-pad-12', label: "That's McClane!", file: 'segment-41.mp3' },
  { id: 'yippee-pad-13', label: 'Someone give me some aspirins', file: 'segment-42.mp3' },
  { id: 'yippee-pad-14', label: 'That hurt', file: 'segment-53.mp3' },
  { id: 'yippee-pad-15', label: "I've got a machine gun", file: 'segment-70.mp3' },
  { id: 'yippee-pad-16', label: 'We are in charge', file: 'we-are-in-charge.mp3' },
  { id: 'yippee-pad-17', label: 'Ho-ho-ho', file: 'ho-ho-ho.mp3' },
  { id: 'yippee-pad-18', label: 'Double Jeopardy', file: 'double_jeapordy.mp3' },
];

/** The asset key a pad binds to: the project's own audio asset,
 *  matched by storageKey or name (the engine looks assets up the
 *  same way — components/SoundBoardPlayer). A clip that has not
 *  landed in the project yet keeps its file name as the key, so
 *  the pad resolves the moment the asset arrives and the next
 *  heal re-binds it. */
export function yippeeSoundBoardAssetKey(project: Project, file: string): string {
  const assets = project.assets || [];
  const exact = assets.find(a => (a.storageKey || a.name) === file);
  if (exact) return exact.storageKey || exact.name;
  const byName = assets.find(a => a.name === file);
  if (byName) return byName.storageKey || byName.name;
  const base = file.replace(/\.[^.]+$/, '').toLowerCase();
  const byBase = assets.find(a => (a.name || '').replace(/\.[^.]+$/, '').toLowerCase() === base);
  if (byBase) return byBase.storageKey || byBase.name;
  // Uploads keep the clip's original file name after a uuid prefix
  // in the storage key, while the Library may show a different
  // display name: a storage key minted from this file still names
  // the same clip.
  const byStoredName = assets.find(a => originalFileName(a.storageKey) === file);
  if (byStoredName) return byStoredName.storageKey || byStoredName.name;
  return file;
}

/** The 18 pads as the board stores them, bound to this project's
 *  assets. An existing pad keeps its own label (a host edit is
 *  never reverted) unless its key names no asset while the file
 *  does resolve — then the key is repaired, never the label. */
function convergedPads(project: Project, existing: SoundPad[]): SoundPad[] {
  const byId = new Map(existing.map(p => [p.id, p]));
  const pads: SoundPad[] = [];
  for (const def of YIPPEE_SOUND_BOARD_PADS) {
    const key = yippeeSoundBoardAssetKey(project, def.file);
    const kept = byId.get(def.id);
    if (kept) {
      const resolves = (project.assets || []).some(a => (a.storageKey || a.name) === kept.assetKey);
      if (resolves || kept.assetKey === key) { pads.push(kept); continue; }
      // The pad's key names no asset in this document. Repair it
      // only when the canonical clip resolves to an asset here; a
      // storage key that names an asset filed elsewhere — the draft,
      // when this is the published snapshot — is kept, never degraded
      // to the bare file name, which no lookup can play. (The live
      // Yippee failure, 2026-12-17: the snapshot heal rewrote every
      // storage-key pad to a bare file name because the snapshot's
      // assets had gone stale, so the dashboard showed "Missing
      // sound" for all 17 pads and the overlay played nothing.)
      const keyResolves = (project.assets || []).some(a => (a.storageKey || a.name) === key);
      pads.push(keyResolves ? { ...kept, assetKey: key } : kept);
      continue;
    }
    pads.push({ id: def.id, label: def.label, assetKey: key });
  }
  return pads;
}

const samePads = (a: SoundPad[], b: SoundPad[]): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether a board's pads are the locked 18, in the manifest's
 *  order. Only an exact label match counts: a board carrying any
 *  other labels — however many pads it has — is not the locked
 *  board. Labels are compared after cleanSoundPads, the same
 *  cleaning every reader applies. */
function padsMatchLocked18(pads: unknown): boolean {
  const cleaned = cleanSoundPads(pads);
  if (cleaned.length !== YIPPEE_SOUND_BOARD_PADS.length) return false;
  return cleaned.every((p, i) => p.label === YIPPEE_SOUND_BOARD_PADS[i].label);
}

/** Seed (and converge) the Yippee Ki Yay sound board. Returns the
 *  same project reference when nothing changes, so callers can
 *  tell (by reference) whether a save-back is needed. */
export function seedYippeeSoundBoard(project: Project): Project {
  if (!project || project.id !== YIPPEE_KI_YAY_PROJECT_ID) return project;
  const tools = [...(project.gameTools || [])];
  const controls = [...(project.controls || [])];
  let changed = false;
  // No "Show Sound Board" button (Jessica, 2026-12-19): the sound
  // is a small area of pad buttons on the dashboard, always
  // accessible — the host presses a pad and its sound plays on the
  // overlay. There is no toggle to show the board's face, so any
  // such control left in the document comes out here, on every
  // heal. A DJ deck's own toggle is not a sound-board button and
  // stays; a sequence step's hidden target is not a button either.
  const deckIds = new Set(tools.filter(t => t.type === 'dj-deck').map(t => t.id));
  for (let i = controls.length - 1; i >= 0; i--) {
    const action = controls[i].action || '';
    if (!action.startsWith('audio.toggle.') || controls[i].sequenceOnly) continue;
    if (deckIds.has(action.slice('audio.toggle.'.length))) continue;
    controls.splice(i, 1);
    changed = true;
  }
  let board = tools.find(t => t.id === YIPPEE_SOUND_BOARD_TOOL_ID && t.type === 'sound-board' && t.enabled);
  if (!board) {
    // Adopt an empty board (e.g. made via the "Create sound board"
    // button) instead of making a second one. A finished board
    // whose pads are the locked 17 is the creator's board and
    // stands — it is never duplicated. A finished board whose pads
    // are NOT the locked 17 is a wrong board: remove it and seed
    // the canonical board in its place below.
    const empty = tools.find(t => t.type === 'sound-board' && t.enabled && cleanSoundPads((t.config as Record<string, unknown> | undefined)?.pads).length === 0);
    const finished = tools.find(t => t.type === 'sound-board' && t.enabled && cleanSoundPads((t.config as Record<string, unknown> | undefined)?.pads).length > 0);
    if (finished) {
      if (padsMatchLocked18((finished.config as Record<string, unknown> | undefined)?.pads)) {
        // The finished board stands — but a toggle stripped above
        // still comes out, so the early return must carry it.
        return changed ? { ...project, gameTools: tools, controls } : project;
      }
      tools.splice(tools.indexOf(finished), 1);
      changed = true;
    }
    if (empty) {
      board = empty;
    } else {
      board = {
        id: YIPPEE_SOUND_BOARD_TOOL_ID,
        type: 'sound-board',
        name: 'Sound Board',
        enabled: true,
        config: { title: 'Sound Board', pads: [] },
      };
      tools.push(board);
      changed = true;
    }
  }
  const existingPads = cleanSoundPads((board.config as Record<string, unknown> | undefined)?.pads);
  const pads = convergedPads(project, existingPads);
  const config = (board.config as Record<string, unknown> | undefined) || {};
  const flagsChanged = board.inToolbox !== true || board.inOverlayBuild !== true
    || config.triggerOnly !== true || !(typeof config.title === 'string' && config.title);
  if (!samePads(pads, existingPads) || flagsChanged) {
    const index = tools.findIndex(t => t.id === board!.id);
    const nextBoard: GameTool = {
      ...board,
      inToolbox: true,
      inOverlayBuild: true,
      config: { ...board.config, title: typeof config.title === 'string' && config.title ? config.title : 'Sound Board', triggerOnly: true, pads },
    };
    tools[index] = nextBoard;
    board = nextBoard;
    changed = true;
  }
  if (!changed) return project;
  return { ...project, gameTools: tools, controls };
}
