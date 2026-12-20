// The Yippee Ki Yay scoreboard — the scoring feature.
//
// Jessica (2026-12-19): the dashboard was missing the scoring
// feature — the one area for the host to control scoring: add and
// remove X's in the strike boxes and add and remove immunity
// tallies, for each of the four teams. The four scoreboards on the
// question card mirror whatever the host's dashboard scoring area
// says: Team 1 with 2 strikes and 3 tallies on the dashboard shows
// 2 red X's and 3 chalk tally marks on the card's Team 1 board,
// and so on for Teams 2, 3 and 4 — the host determines how many
// X's/strikes and how many tallies are present.
//
// The scoreboard itself is never rebuilt: the four boards are baked
// into Jessica's frame image (exactly three strike squares per
// team, red X marks inside the squares, chalk tally marks in the
// IMMUNITY plates, no score display — components/GameInfoTools.tsx
// renders only the marks). This module is the one place that names
// the canonical board, so the heal and the test read the same shape.
//
// Seeding follows the sound-board pattern (lib/yippee-sound-board):
// the heal adds the board when Yippee has none, repairs it when it
// is missing, disabled, or wrong, and stands aside when a correct
// board is already there — a creator's correct board is never
// touched, and its id is kept, so live state and controls keyed by
// it survive. A board's starting strikes/immunities are the host's
// own values (the editor lets the host set them), so a repair keeps
// valid ones and only fills in 0 where one is missing or invalid.
// Gated on the Yippee project only — any other project is left
// untouched, because nothing appears on a dashboard or overlay
// until the user puts it there from the Library. Idempotent: a
// board that already matches comes back unchanged.

import { YIPPEE_KI_YAY_PROJECT_ID } from './project';
import type { GameTool, Project } from './project';

/** The seeded board's stable id, so the heal never duplicates it
 *  when Yippee has no board at all. A board the creator already
 *  has keeps its own id — the seed adopts it, never renames it. */
export const YIPPEE_SCOREBOARD_TOOL_ID = 'yippee-scoreboard';

/** The four teams, in the order the frame's boards show them:
 *  Team 1 top-left, Team 2 top-right, Team 3 bottom-left,
 *  Team 4 bottom-right. The overlay maps entries to boards by
 *  order, so the names must be exactly these, in this order, for
 *  the mirror to land on the right boards. */
export const YIPPEE_SCOREBOARD_TEAMS = ['Team 1', 'Team 2', 'Team 3', 'Team 4'];

/** Stable ids for entries the seed creates, so live state keyed by
 *  entry id survives a re-seed. Entries the creator already has
 *  keep their own ids. */
export const YIPPEE_SCOREBOARD_TEAM_IDS = ['yippee-team-1', 'yippee-team-2', 'yippee-team-3', 'yippee-team-4'];

type ScoreboardEntry = { id: string; name: string; score: number; immunities: number };

/** A starting value the host set is theirs: keep a finite number
 *  (clamped at zero — strikes and immunities are never negative),
 *  and fill in 0 where one is missing or invalid. */
function startingValue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/** The canonical four entries. Existing entries keep their ids by
 *  position (so live state keyed by them survives) and any extra
 *  fields they carry; only the name and the starting values are
 *  set. Missing positions get fresh entries with stable ids. */
export function yippeeScoreboardEntries(existing: unknown): ScoreboardEntry[] {
  const list = Array.isArray(existing) ? existing : [];
  return YIPPEE_SCOREBOARD_TEAMS.map((name, i) => {
    const raw = list[i] && typeof list[i] === 'object' ? (list[i] as Record<string, unknown>) : null;
    return {
      ...(raw || {}),
      id: raw && typeof raw.id === 'string' && raw.id ? raw.id : YIPPEE_SCOREBOARD_TEAM_IDS[i],
      name,
      score: startingValue(raw?.score),
      immunities: startingValue(raw?.immunities),
    };
  });
}

const sameEntries = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether a board already matches the canonical shape exactly:
 *  a strikes scoreboard, enabled, in the toolbox and the overlay
 *  build, trigger-only, with exactly the four teams in order.
 *  Anything else is repaired, never stood aside for. */
function isCorrectScoreboard(tool: GameTool): boolean {
  if (tool.type !== 'scoreboard' || !tool.enabled) return false;
  const config = (tool.config || {}) as Record<string, unknown>;
  if (config.scoreMode !== 'strikes') return false;
  if (tool.inToolbox !== true || tool.inOverlayBuild !== true) return false;
  if (config.triggerOnly !== true) return false;
  const entries = Array.isArray(config.entries) ? config.entries : [];
  if (entries.length !== YIPPEE_SCOREBOARD_TEAMS.length) return false;
  return entries.every((entry, i) => entry && typeof entry === 'object' && (entry as Record<string, unknown>).name === YIPPEE_SCOREBOARD_TEAMS[i]);
}

/** Seed (and repair) the Yippee Ki Yay scoreboard. Returns the same
 *  project reference when nothing changes, so callers can tell (by
 *  reference) whether a save-back is needed. */
export function seedYippeeScoreboard(project: Project): Project {
  if (!project || project.id !== YIPPEE_KI_YAY_PROJECT_ID) return project;
  const tools = [...(project.gameTools || [])];
  const boards = tools.filter(t => t.type === 'scoreboard');
  // Prefer an enabled strikes board; then any strikes board; then
  // any scoreboard at all (a points board is converted — the frame
  // has strike squares and immunity plates, so only strikes can
  // drive its marks). Any further scoreboard is an extra: Yippee
  // has exactly one frame with four boards, so exactly one board.
  const strikeScoreboard = (tool: GameTool) => (tool.config as Record<string, unknown> | undefined)?.scoreMode === 'strikes';
  const board = boards.find(t => t.enabled && strikeScoreboard(t))
    || boards.find(t => strikeScoreboard(t))
    || boards[0];
  let changed = false;
  if (!board) {
    tools.push({
      id: YIPPEE_SCOREBOARD_TOOL_ID,
      type: 'scoreboard',
      name: 'Scoreboard',
      enabled: true,
      inToolbox: true,
      inOverlayBuild: true,
      config: { scoreMode: 'strikes', triggerOnly: true, entries: yippeeScoreboardEntries([]) },
    });
    changed = true;
  } else {
    const config = (board.config || {}) as Record<string, unknown>;
    const entries = yippeeScoreboardEntries(config.entries);
    const name = typeof board.name === 'string' && board.name ? board.name : 'Scoreboard';
    const repaired: GameTool = {
      ...board,
      name,
      enabled: true,
      inToolbox: true,
      inOverlayBuild: true,
      config: { ...config, scoreMode: 'strikes', triggerOnly: true, entries },
    };
    const same = board.enabled === true && board.inToolbox === true && board.inOverlayBuild === true
      && board.name === name && config.scoreMode === 'strikes' && config.triggerOnly === true
      && sameEntries(config.entries, entries);
    if (!same) {
      tools[tools.indexOf(board)] = repaired;
      changed = true;
    }
    // One frame, one board: any further scoreboard is an extra.
    for (const extra of boards) {
      if (extra === board) continue;
      tools.splice(tools.indexOf(extra), 1);
      changed = true;
    }
  }
  if (!changed) return project;
  return { ...project, gameTools: tools };
}
