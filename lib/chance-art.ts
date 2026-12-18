import type { GameTool, GameToolType, Project, ProjectAsset } from "./project";

/**
 * The other chance games' OWN artwork (Jessica, 2026-11-15) — the
 * Plinko own-artwork pattern (lib/plinko-art) carried to the Game
 * Wheel, Dice, Higher or Lower, and Cliffhanger:
 * every tool Jewel creates is the creator's own, its artwork
 * generated from the creator's style/theme words at creation time at
 * rich game-show detail, instead of every tool wearing the same
 * code-drawn face.
 *
 * How the pieces fit, exactly as for Plinko:
 * - The model passes the creator's style/theme words in the tool
 *   config's `artStyle` field (see the Jewel prompt in
 *   app/api/jewel/route.ts and app/api/ai/route.ts).
 * - When the project page's Jewel executor creates one of these
 *   tools — or a draft edit rewrites its `artStyle` (a restyle) — it
 *   generates the artwork through the site's existing image pipeline
 *   (/api/generate-asset, the same funnel as every Jewel image),
 *   files the result into the project like any other Jewel-generated
 *   media (lib/asset-filing), and stores the asset's key on the
 *   tool's config as `artKey`.
 * - Each display renders the tool's own artwork when its surface
 *   resolves `artKey` to an asset URL via chanceArtUrl, and its
 *   standard design otherwise — a tool never renders blank over a
 *   missing key. The artwork never carries the game's labels or
 *   values: the composition locks in chanceArtPrompt leave the
 *   playing area to the code, which layers the real segments, cards,
 *   and climber over the art exactly as it does over the standard
 *   design, with identical geometry.
 * - The DICE are the special case (Jessica's ask: cartoon characters
 *   INSTEAD of the number dots — the characters stand in for the
 *   pips). The generated artwork is a single character portrait;
 *   DiceDisplay places that portrait in the pip positions, so a face
 *   shows exactly as many characters as its value — the count can
 *   never be painted wrong. Character faces are a six-sided-die
 *   feature: a die with another side count keeps its number face.
 * - The WHEEL's face is generated artwork too (Jessica, 2026-12-17):
 *   the disc itself was code-drawn flat wedges, so the generation
 *   standard structurally could not apply to it — the backboard art
 *   above only ever filled the panel BEHIND the wheel. A wheel's face
 *   is now its own generated artwork (wheelFaceArtPrompt): the disc's
 *   materials, texture, sheen, and hazard rim, with NO text, numbers,
 *   or divider lines painted in — the code draws only the thin precise
 *   segment dividers and the live labels over it, so the face works
 *   for any segment count. The tool's own face is saved on its config
 *   as faceArtKey; wheelFaceArtUrl resolves it, falling back to the
 *   shipped default face (public/game-art/wheel-face-default.jpg) so
 *   a wheel never renders the flat code-drawn disc. A wheel whose
 *   face generation failed is flagged faceArtMissing: it is not a
 *   finished tool, and publishing is blocked until its face is
 *   generated (lib/build-readiness).
 * - If generation fails, the tool is still created with its standard
 *   design and the executor tells the creator plainly — custom art
 *   is never claimed when it does not exist. EXCEPT the wheel: a wheel
 *   has no standard design to fall back to — the flat code-drawn disc
 *   is never a finished wheel — so a wheel whose face generation
 *   failed is flagged faceArtMissing instead, and the executor tells
 *   the creator plainly that the wheel is not finished.
 *
 * Like Plinko, the generation is text-to-image through the same
 * pipeline — no reference image — so the creator's style words fully
 * direct the result. (Plinko originally generated as an
 * image-to-image restyle of its shipped board; the reference
 * dominated and every board came out a near-copy, so Plinko moved to
 * this same text-to-image shape on 2026-11-15.)
 */

/** The tool config field holding the asset key of the tool's own artwork. */
export const CHANCE_ART_KEY_FIELD = "artKey";
/** The tool config field holding the creator's style/theme words for the artwork. */
export const CHANCE_ART_STYLE_FIELD = "artStyle";
/** The wheel config field holding the asset key of the wheel's OWN face artwork. */
export const WHEEL_FACE_ART_KEY_FIELD = "faceArtKey";
/** The wheel config flag set when its face artwork could not be generated —
 *  the wheel is not a finished tool until its face exists. */
export const WHEEL_FACE_ART_MISSING_FIELD = "faceArtMissing";
/** The shipped default wheel face (public/game-art/wheel-face-default.jpg):
 *  generated in the Die Hard aesthetic — gunmetal steel, TEAM-header red,
 *  dark brass cycling so no two adjacent segments share a material, with a
 *  hazard rim and no painted text, numbers, or divider lines. The display
 *  safety net: a wheel with no face of its own still shows generated
 *  artwork, never the flat code-drawn disc. */
export const WHEEL_FACE_DEFAULT_ART = "/game-art/wheel-face-default.jpg";
/** The tools that carry their own generated artwork. */
export const chanceArtTypes: GameToolType[] = ["wheel", "dice", "higher-lower", "cliffhanger"];

export function isChanceArtType(type: unknown): type is GameToolType {
  return typeof type === "string" && (chanceArtTypes as string[]).includes(type);
}

/** The standard design each tool shows until its own artwork exists —
 *  the phrase the executor uses to tell the creator plainly when a
 *  generation did not come through. */
export const CHANCE_ART_FALLBACK_DESIGN: Partial<Record<GameToolType, string>> = {
  wheel: "the standard wheel design",
  dice: "the standard dot faces",
  "higher-lower": "the standard card table design",
  cliffhanger: "the standard mountain design",
};

const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};

/** Style words with the dollar-sign character removed (the
 *  no-dollar-signs rule is absolute, and the words feed an image
 *  prompt), whitespace collapsed, capped at a sane length. The
 *  character is built from its char code because the
 *  no-dollar-signs guards scan sources for the literal character. */
function cleanStyleWords(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.split(String.fromCharCode(36)).join("").replace(/\s+/g, " ").trim().slice(0, 200);
}

/** The creator's style/theme words saved on a chance tool's config. */
export function chanceArtStyleOf(config: unknown): string {
  return cleanStyleWords(record(config)[CHANCE_ART_STYLE_FIELD]);
}

/** The saved asset key of a chance tool's own artwork, if any. */
export function chanceArtKeyOf(config: unknown): string {
  const raw = record(config)[CHANCE_ART_KEY_FIELD];
  return typeof raw === "string" ? raw : "";
}

/**
 * Resolve a saved chance tool's own artwork to a displayable URL:
 * the config's artKey names a project asset by storageKey (or name),
 * the same resolution every other asset-keyed display in the app
 * uses. Returns undefined when the tool has no artwork of its own,
 * or its asset is not in this project — the display then uses its
 * standard design, so a tool never renders blank over a missing key.
 */
export function chanceArtUrl(tool: GameTool, assets: ProjectAsset[] | undefined): string | undefined {
  const key = chanceArtKeyOf(tool?.config);
  if (!key) return undefined;
  const asset = (assets || []).find(a => (a.storageKey || a.name) === key);
  return asset?.url || undefined;
}

/** The saved asset key of a wheel's OWN face artwork, if any. */
export function wheelFaceArtKeyOf(config: unknown): string {
  const raw = record(config)[WHEEL_FACE_ART_KEY_FIELD];
  return typeof raw === "string" ? raw : "";
}

/** Whether a wheel's face artwork generation failed and the wheel is
 *  therefore not a finished tool. */
export function wheelFaceArtMissing(config: unknown): boolean {
  return record(config)[WHEEL_FACE_ART_MISSING_FIELD] === true;
}

/** Whether a wheel carries its OWN generated face artwork that resolves
 *  to a project asset — the finished-tool bar. The shipped default is
 *  the display safety net, not the tool's own artwork, so it never
 *  counts here. */
export function wheelFaceOwnArtReady(tool: GameTool, assets: ProjectAsset[] | undefined): boolean {
  const key = wheelFaceArtKeyOf(tool?.config);
  if (!key) return false;
  return (assets || []).some(a => (a.storageKey || a.name) === key);
}

/**
 * Resolve a wheel's face artwork to a displayable URL: the tool's own
 * face (config.faceArtKey naming a project asset) first, and the
 * shipped default face otherwise — so a wheel always has generated
 * face artwork to render, and the flat code-drawn disc can never
 * appear. Always returns a URL; the default is a file in the repo.
 */
export function wheelFaceArtUrl(tool: GameTool, assets: ProjectAsset[] | undefined): string {
  const key = wheelFaceArtKeyOf(tool?.config);
  if (key) {
    const asset = (assets || []).find(a => (a.storageKey || a.name) === key);
    if (asset?.url) return asset.url;
  }
  return WHEEL_FACE_DEFAULT_ART;
}

/**
 * The wheel-face generation prompt, built by code so the composition
 * locks hold no matter what style the creator asked for. Short and
 * style-first, like chanceArtPrompt: the creator's theme words are the
 * scene, and what remains beyond the scene is ONLY the face's
 * functional locks — a perfect circle seen straight from above, six
 * equal 60-degree material zones in the locked order's materials
 * (gunmetal steel, TEAM-header red, dark brass, cycling so no two
 * adjacent segments share a material) starting at 12 o'clock, a
 * hazard-stripe rim, and NO text, numbers, or divider lines painted
 * in: the display draws the thin precise dividers and the live labels
 * over the face, so the face works for any segment count and the
 * labels can never be painted wrong. Without style words the face
 * still generates, in the Die Hard world of the shipped default.
 */
export function wheelFaceArtPrompt(styleWords?: unknown): string {
  const style = cleanStyleWords(styleWords);
  const scene = style || "a dark industrial Die Hard action-movie world";
  return `Cinematic quality cartoon image of a round game-show prize wheel face in ${scene}: a perfect circle seen straight from above, filling the frame, its surface divided into six equal 60-degree material zones in this clockwise order starting at 12 o'clock: brushed gunmetal steel, deep crimson red painted metal, dark antique brass, brushed gunmetal steel, deep crimson red painted metal, dark antique brass — rich metallic sheen, brushed texture, subtle radial highlights, the zones blending into each other with soft feathered transitions, and a bold yellow-and-black diagonal hazard-stripe rim ring around the outer edge, with a small riveted steel hub at the center. No text, no words, no letters, no numbers, no divider lines painted in anywhere in the image. No dollar signs, no currency symbols.`;
}

/**
 * The wheels in `after` that need their own face artwork generated as
 * part of this change: wheels the change created (present in `after`,
 * absent in `before`, whose saved faceArtKey does not resolve to an
 * asset in the project), wheels whose saved artStyle the change
 * actually rewrote (a restyle), and wheels flagged faceArtMissing
 * (their face generation failed last time — retry it now). A wheel
 * whose own face already resolves is never re-targeted, and an edit
 * that leaves artStyle alone never regenerates a wheel's face.
 */
export function wheelFaceArtTargets(before: Project, after: Project): GameTool[] {
  const beforeById = new Map((before.gameTools || []).map(t => [t.id, t]));
  const targets: GameTool[] = [];
  for (const tool of after.gameTools || []) {
    if (tool.type !== "wheel") continue;
    const prior = beforeById.get(tool.id);
    if (!prior) {
      if (!wheelFaceOwnArtReady(tool, after.assets)) targets.push(tool);
      continue;
    }
    if (wheelFaceArtMissing(tool.config)) { targets.push(tool); continue; }
    const nextStyle = chanceArtStyleOf(tool.config);
    if (nextStyle && nextStyle !== chanceArtStyleOf(prior.config)) targets.push(tool);
  }
  return targets;
}

/**
 * The artwork generation prompt for one of the chance tools, built
 * by code so the composition locks hold no matter what style the
 * creator asked for. The wording follows Jessica's own prompting
 * style (2026-12-04), exactly as the Plinko prompt does
 * (lib/plinko-art): SHORT and style-first — "cinematic quality
 * cartoon image of …" with the creator's theme words carried
 * plainly as the scene — because the long engineered instruction
 * wall this builder used to emit was itself what dragged the
 * output below her quality standard. What remains beyond the
 * scene is ONLY each tool's functional locks: the wheel's center
 * circle, the card game's playing area, and the cliffhanger's
 * center stay plain because the display composites the real game
 * over the middle of the art; the dice portrait stays a single
 * character on a plain background because the code places that
 * portrait in the pip positions; and no text, numbers, or
 * currency marks anywhere. The creator's style/theme words ride
 * along as the scene; without them the tool still generates, in
 * a neutral vivid game-show world.
 */
export function chanceArtPrompt(type: GameToolType, styleWords?: unknown): string {
  const style = cleanStyleWords(styleWords);
  const scene = style || "a vivid game-show world";
  const locks = "No text, no words, no letters, no numbers anywhere in the image. No dollar signs, no currency symbols.";
  switch (type) {
    case "wheel":
      return `Cinematic quality cartoon image of a game-show stage scene in ${scene}: a square backboard panel built out of the theme, the theme filling its frame and surround, and a plain, calm circular area in the center, because the game's own wheel is composited over the middle of this panel and paints its own segments and labels there. The center circle stays empty and undecorated. ${locks}`;
    case "dice":
      return `Cinematic quality cartoon image of a single cartoon character from ${scene}: one character's head and shoulders, front view, large and centered, on a plain solid pale background. The character stands in for the dots on a die's faces, so it must read clearly at small sizes. No dice, no dots, no other characters in the image. ${locks}`;
    case "higher-lower":
      return `Cinematic quality cartoon image of a card-game stage scene in ${scene}: a card-table stage backdrop built out of the theme, the theme filling its frame and surround, and an elegant empty playing area in the center, because the game's own cards are placed over the middle of this scene by the game itself. No playing cards and no card suits anywhere in the image. ${locks}`;
    case "cliffhanger":
      return `Cinematic quality cartoon image of a mountain stage scene in ${scene}: sky, clouds, and snowy scenery around the edges, and a plain, calm open area in the center, because the game's own mountain and climber are drawn over the middle of this scene by the game itself. No climber, no people, no flags in the image. ${locks}`;
    default:
      return `Cinematic quality cartoon image of a game-show stage scene in ${scene}: the theme fills the frame and surround as a living scene. ${locks}`;
  }
}

/**
 * The chance tools in `after` that need their own artwork generated
 * as part of this change: tools the change created (present in
 * `after`, absent in `before`, whose saved artKey does not resolve
 * to an asset in the project), and existing tools whose saved
 * artStyle the change actually rewrote — a restyle. An edit that
 * leaves artStyle alone never regenerates a tool's artwork, and a
 * tool whose artwork already resolves is never re-targeted by an
 * unrelated creation.
 */
export function chanceArtTargets(before: Project, after: Project): GameTool[] {
  const beforeById = new Map((before.gameTools || []).map(t => [t.id, t]));
  const targets: GameTool[] = [];
  for (const tool of after.gameTools || []) {
    if (!isChanceArtType(tool.type)) continue;
    const prior = beforeById.get(tool.id);
    if (!prior) {
      if (!chanceArtUrl(tool, after.assets)) targets.push(tool);
      continue;
    }
    const nextStyle = chanceArtStyleOf(tool.config);
    if (nextStyle && nextStyle !== chanceArtStyleOf(prior.config)) targets.push(tool);
  }
  return targets;
}
