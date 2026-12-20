import type { Project, GameTool } from './project';
import { YIPPEE_KI_YAY_PROJECT_ID } from './project';
import { canonicalWheelSegment } from './wheel-segments';

/** The Yippee Ki Yay wheel draw (Jessica, 2026-12-20): when the
 *  wheel lands on a category, the random draw from that category's
 *  pool happens behind the scenes — the draw lands on the card back
 *  there, and the button only calls the already-staged card to the
 *  overlay. The pools are present pools, not visible panels: after
 *  the draw the host reads what was drawn in the dashboard status
 *  box (the category, and for a clip category the drawn title),
 *  never on the overlay.
 *
 *  What each landing draws, and how the staged draw is shown:
 *  - TRIVIA → the Trivia question-card, 'draw-stage': a random
 *    unused question is staged on the card (cleared, no frame
 *    drawn); the Trivia button's show prefers the staged question,
 *    so press 1 calls it instead of drawing a new one.
 *  - PICK FIVE → the card-source random-picker, 'draw-private':
 *    a random unused topic is staged (cleared, staged); the Pick
 *    Five button's toggle shows the staged pick.
 *  - WOULD YOU RATHER → the image-source random-picker,
 *    'draw-private': a random unused image is staged; the Would
 *    You Rather button's toggle shows it.
 *  - MOVIE CLIP / TV THEME SONGS / NAME THAT ARTIST → the
 *    dashboard-only picker for that list, 'draw-private': the
 *    title is drawn privately (dashboard only, never the overlay);
 *    the host searches YouTube for it and the Clip Card button
 *    calls the staged clip.
 *
 *  The lookup is structural, not by a guessed name: Yippee holds
 *  exactly one question-card (Trivia), exactly one non-dashboard
 *  card picker (Pick Five), exactly one image picker (Would You
 *  Rather), and exactly one dashboard-only picker per clip list.
 *  Fail-closed: anything else — another project, an unknown
 *  segment, a missing or duplicated tool — draws nothing. */
export type WheelDrawTarget = { tool: GameTool; action: 'draw-private' | 'draw-stage'; category: string; clip: boolean };

const norm = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '');

const CLIP_CATEGORIES: Record<string, string> = {
  'MOVIE CLIP': 'Movie Clip',
  'TV THEME SONGS': 'TV Theme Songs',
  'NAME THAT ARTIST': 'Name That Artist',
};

export function yippeeWheelDrawTarget(project: Project, segment: string): WheelDrawTarget | null {
  if (project.id !== YIPPEE_KI_YAY_PROJECT_ID) return null;
  const canonical = canonicalWheelSegment(segment);
  if (!canonical) return null;
  const tools = project.gameTools || [];
  const one = (list: GameTool[]): GameTool | null => (list.length === 1 ? list[0] : null);
  const enabled = (t: GameTool): boolean => t.enabled === true;
  if (canonical === 'TRIVIA') {
    const tool = one(tools.filter((t) => enabled(t) && t.type === 'question-card'));
    return tool ? { tool, action: 'draw-stage', category: 'Trivia', clip: false } : null;
  }
  if (canonical === 'PICK FIVE') {
    const tool = one(tools.filter((t) => enabled(t) && t.type === 'random-picker' && (t.config || {}).source === 'cards' && (t.config || {}).dashboardOnly !== true));
    return tool ? { tool, action: 'draw-private', category: 'Pick Five', clip: false } : null;
  }
  if (canonical === 'WOULD YOU RATHER') {
    const tool = one(tools.filter((t) => enabled(t) && t.type === 'random-picker' && (t.config || {}).source === 'images'));
    return tool ? { tool, action: 'draw-private', category: 'Would You Rather', clip: false } : null;
  }
  const clipName = CLIP_CATEGORIES[canonical];
  if (!clipName) return null;
  const tool = one(tools.filter((t) => enabled(t) && t.type === 'random-picker' && (t.config || {}).dashboardOnly === true && norm(String(t.name || '')) === norm(clipName)));
  return tool ? { tool, action: 'draw-private', category: clipName, clip: true } : null;
}
