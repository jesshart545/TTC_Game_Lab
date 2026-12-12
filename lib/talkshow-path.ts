import type { Project, ProjectAsset } from "./project";
import { assetBackdropText, backgroundAssets } from "./backdrop-text";
import { fontCatalog } from "./fonts";
import type { ChangeItem } from "./gameshow-path";

/**
 * Talk Show or Classroom — Imagine and Create path data, in the layout
 * Jessica dictated (2026-11-04) after judging the earlier page "way too
 * much going on": eight areas, one subject each, in HER order — theme &
 * subject first (the box Jewel checks off once answered), background,
 * title sign (which Jewel suggests once a background exists), opening
 * prompt, then the optional areas: research, quiz or follow-up questions,
 * media, and "Anything we missed?". Governing rules: SHOW, don't describe
 * — every capability is demonstrated with a real visual — and the goal is
 * always to keep the user engaged and on task.
 *
 * Everything the path SAYS lives here as data, in the Gameshow shape
 * (per-area meta, quoted example asks, "What you can change" lists).
 * Every change named in those lists is a real field of a real editor or
 * a real Jewel capability. Area completeness never lives here: it comes
 * only from lib/workflow-progress.ts (evaluateWorkflow).
 */

/** The tool types that belong to a talk show's own creation space: the
 * quiz and its cards. Gameshow tools (wheels, boards, scoreboards,
 * dice…) are never pictured or listed in a talk project — the talk
 * toolbox shows talk pieces only (Jessica, 2026-11-03). YouTube is a
 * private dashboard search panel, not a talk tool, so it is never
 * listed or counted here (Jessica, 2026-12-12). */
export const TALK_TOOL_TYPES: readonly string[] = ["trivia-list", "question-card", "blank-card", "card-list"];

export const TALK_CREATIVITY_BANNER = "The ready-made shows are starting points, not limits. If you can describe it, Jewel will try to make it happen — this site exists to accommodate your creativity.";

/** "What you can change" lists — real fields of real editors/capabilities only. */

export const SLIDES_CHANGES: ChangeItem[] = [
  { label: "The order", sub: "By hand — the arrows on each deck row. Jewel can advise on the order, never reorder it herself" },
  { label: "What goes in the deck", sub: "Anything you've made — sign, backdrops, quiz, YouTube, packages, placed media" },
];

/** Example quiz used only when the project has no saved quiz yet. */
export const EXAMPLE_QUIZ: { question: string; options: string[]; correctIndex: number }[] = [
  { question: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter"], correctIndex: 1 },
  { question: "How many sides does a hexagon have?", options: ["Five", "Six", "Eight"], correctIndex: 1 },
  { question: "Which ocean is the largest?", options: ["Atlantic", "Indian", "Pacific"], correctIndex: 2 },
];

/** A clearly-labelled sample research answer, demonstrated interactively:
 * the sample question on a card, its findings revealed one tap at a time,
 * each with its source — the shape of every real answer Jewel gives. */
export const SAMPLE_RESEARCH = {
  question: "“What should my class know about the water cycle?”",
  findings: [
    { text: "Most classroom sources describe the water cycle in four stages: evaporation, condensation, precipitation, and collection.", source: "Source · a national science-education site" },
    { text: "About 96.5% of Earth's water sits in the oceans — the freshwater a class drinks is a small share, mostly ice and groundwater.", source: "Source · an encyclopedia entry on the water cycle" },
  ],
  note: "A demonstration — your answers come from live web results, with their real sources linked.",
};

/** The talk-show twin of SAMPLE_RESEARCH: the same shape — one sample
 * question, findings with sources, the shared note — but a talk-show
 * question for a talk show, so the Research demonstration never shows a
 * classroom sample in a talk show (kind purity, Jessica, 2026-12-12). */
export const SAMPLE_RESEARCH_TALK = {
  question: "“What makes a talk show opening land with its audience?”",
  findings: [
    { text: "Hosts who open with one clear question hold their audience's attention longer than hosts who open with a long introduction.", source: "Source · a talk-show hosting guide" },
    { text: "A short opening question works best when it invites the audience to answer along — a show's first minute sets its tone.", source: "Source · an audience-engagement article" },
  ],
  note: "A demonstration — your answers come from live web results, with their real sources linked.",
};

/** The sample opening prompt lettered in the Prompt step's examples. */
export const SAMPLE_PROMPT = "Tonight's talking point: small habits, big change";

/**
 * Fonts offered in the lettering demonstrations: the site's real display
 * fonts — the self-hosted catalog faces (the ones carrying a font file),
 * picked for sign character across the catalog's groups. The system
 * stacks that open the catalog (Arial, Georgia, Verdana, Trebuchet MS,
 * Monospace) are never offered here: a sign is lettered in a display
 * face, the way the product actually letters it.
 */
const DEMO_FONT_NAMES = ["Bebas Neue", "Playfair Display", "Pacifico", "Anton", "Cinzel", "Bungee", "Monoton", "Montserrat"];
export const DEMO_FONTS: { name: string; family: string }[] = DEMO_FONT_NAMES
  .map(name => fontCatalog.find(font => font.name === name))
  .filter((font): font is (typeof fontCatalog)[number] => Boolean(font && "file" in font))
  .map(font => ({ name: font.name, family: font.family }));

/** Color pairs offered in the backdrop-text demonstration. */

/** The project's sign backdrop asset, or the first background to letter over. */
export function demoBackdrop(project: Project): ProjectAsset | null {
  const backgrounds = backgroundAssets(project);
  return backgrounds.find(asset => asset.sign) || backgrounds[0] || null;
}

/** The text spec a demo should show: the asset's own, or a starter over the show name. */
export function demoTextSpec(project: Project, asset: ProjectAsset | null): { text: string; fontFamily: string; textColor: string; accentColor?: string } {
  const own = assetBackdropText(asset);
  if (own) return own;
  return {
    text: (project.name || "Your Show").trim() || "Your Show",
    fontFamily: DEMO_FONTS[0]?.family || "Georgia, serif",
    textColor: "#ffd700",
    accentColor: "#b3123f",
  };
}
