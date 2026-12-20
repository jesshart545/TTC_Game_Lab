import type { Project } from './project';

/** The Yippee Ki Yay wheel segments, in Jessica's locked order
 *  (from her video and the number-to-task mapping, 2026-12-17):
 *  1 TRIVIA, 2 PICK FIVE, 3 TV THEME SONGS, 4 MOVIE CLIP,
 *  5 WOULD YOU RATHER, 6 NAME THAT ARTIST.
 *
 *  The wheel on the site showed 1 TRIVIA, 2 MOVIE, 3 PICK 5,
 *  4 T.V. THEMES, 5 W U RATHER, 6 MUSIC — the wrong labels in the
 *  wrong order — because the wheel tool's config.segments were
 *  saved that way and every surface (the spinning wheel, the
 *  landing readout, the dashboard preview, the published overlay)
 *  reads config.segments verbatim. This module canonicalizes a
 *  saved segment list back to the locked order whenever the six
 *  segments are all present under a recognizable alias, and leaves
 *  any other segment list alone (fail-closed: a wheel for another
 *  game, or a partial list, is never rewritten). */
export const YIPPEE_WHEEL_SEGMENTS = ['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST'];

const norm = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Recognizable spellings of each locked segment, normalized the
 *  same way (punctuation and spaces stripped): "Pick 5" and
 *  "PICK FIVE" are the same segment; "T.V. THEMES", "TV Themes"
 *  and "TV THEME SONGS" are the same; "MUSIC" is the round the
 *  host calls "Name That Artist". */
const SEGMENT_ALIASES: Array<[string[], string]> = [
  [['trivia'], 'TRIVIA'],
  [['pickfive', 'pick5'], 'PICK FIVE'],
  [['tvthemesongs', 'tvthemes', 'tvtheme'], 'TV THEME SONGS'],
  [['movieclip', 'movie'], 'MOVIE CLIP'],
  [['wouldyourather', 'wurather'], 'WOULD YOU RATHER'],
  [['namethatartist', 'music'], 'NAME THAT ARTIST'],
];

/** The locked segment list, in locked order, when the given
 *  segments are exactly the six locked segments under any
 *  recognizable alias — or null when they are not (a different
 *  wheel, a partial list, a duplicate, or an unknown label). */
export function canonicalWheelSegments(segments: unknown): string[] | null {
  if (!Array.isArray(segments) || segments.length !== YIPPEE_WHEEL_SEGMENTS.length) return null;
  const mapped = segments.map(segment => {
    const n = norm(String(segment ?? ''));
    const hit = SEGMENT_ALIASES.find(([aliases]) => aliases.includes(n));
    return hit ? hit[1] : null;
  });
  if (mapped.some(segment => segment === null)) return null;
  const seen = new Set(mapped);
  if (seen.size !== YIPPEE_WHEEL_SEGMENTS.length) return null;
  return YIPPEE_WHEEL_SEGMENTS.slice();
}

/** The locked segment a single saved segment spells, or null when it
 *  is not one of the six (a different wheel, or an unknown label). */
export function canonicalWheelSegment(segment: unknown): string | null {
  const n = norm(String(segment ?? ''));
  const hit = SEGMENT_ALIASES.find(([aliases]) => aliases.includes(n));
  return hit ? hit[1] : null;
}

/** Rewrite a wheel tool's config.segments to the locked order
 *  whenever its six segments canonicalize; otherwise leave the
 *  tool alone. Returns the same project reference when nothing
 *  changes, so callers can tell (by reference) whether a save-back
 *  is needed. */
export function repairWheelSegments(project: Project): Project {
  const tools = project.gameTools || [];
  let changed = false;
  const nextTools = tools.map(tool => {
    if (tool.type !== 'wheel' || !tool.enabled) return tool;
    const segments = tool.config?.segments;
    if (!Array.isArray(segments)) return tool;
    const canonical = canonicalWheelSegments(segments);
    if (!canonical) return tool;
    if (canonical.join('|') === segments.join('|')) return tool;
    changed = true;
    return { ...tool, config: { ...tool.config, segments: canonical } };
  });
  if (!changed) return project;
  return { ...project, gameTools: nextTools };
}

/** Normalize every wheel tool's style to the Die Hard metallic
 *  wheel (Jessica, 2026-12-17 19:35 CST: if the ugly wheel ever
 *  appears as a tool created by this site, the site has a fatal
 *  flaw). A wheel created without an explicit style defaults to
 *  the hazard Die Hard wheel — gunmetal steel, TEAM-header red,
 *  dark brass — never the plain-black / flat one. An explicit
 *  'classic' is the creator's own choice (the bright Wheel of
 *  Fortune wheel they picked in the editor) and is always
 *  preserved: the heal never overpowers a creator's explicit
 *  design. Only a missing, mistyped, or otherwise unrecognized
 *  style is normalized to hazard. Returns the same project
 *  reference when nothing changes. */
export function repairWheelStyle(project: Project): Project {
  const tools = project.gameTools || [];
  let changed = false;
  const nextTools = tools.map(tool => {
    if (tool.type !== 'wheel' || !tool.enabled) return tool;
    const style = (tool.config as Record<string, unknown> | undefined)?.wheelStyle;
    if (style === 'classic' || style === 'hazard') return tool;
    changed = true;
    return { ...tool, config: { ...tool.config, wheelStyle: 'hazard' } };
  });
  if (!changed) return project;
  return { ...project, gameTools: nextTools };
}
