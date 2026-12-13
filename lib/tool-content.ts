import type { GameTool, Project } from "./project";
import { listCards, pickerCards, savedListEntries } from "./card-lists";
import { questionPool } from "./question-cards";
import { deckTracks } from "./dj-deck";
import { cleanSoundPads } from "./sound-board";
import { toolDefaults } from "./game-tools";

/**
 * Whether a tool is real, designed material for its project — the
 * Library's "Game tools" rule (Jessica, 2026-12-12, hard rule): the
 * Library lists ONLY tools that were explicitly designed and made
 * for the game, with their real contents. Blank tool/card templates
 * — empty, unused, never asked for — never appear as rows inside
 * the library. Creating a new tool happens through Jewel / creation,
 * outside the library view.
 *
 * A tool counts as real when it carries creator content: questions,
 * cards, list entries, board cells, wheel segments, picks, poll
 * options, deck tracks, sound pads, a dice portrait, board artwork
 * — or when the tool IS its configuration with no empty state
 * (a countdown, a coin, a bank, a scoreboard, a City Crime Scene
 * case). A tool that still carries exactly its stock defaults
 * (lib/game-tools toolDefaults) never had anything of its own put
 * into it, so it counts as blank. Unknown types default to real:
 * never hide what this test cannot judge.
 */

const nonEmptyText = (input: unknown): boolean =>
  typeof input === "string" && input.trim().length > 0;

const nonEmptyStrings = (input: unknown): string[] =>
  (Array.isArray(input) ? input : [])
    .map(entry => (typeof entry === "string" || typeof entry === "number" ? String(entry).trim() : ""))
    .filter(Boolean);

const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const realQuestions = (input: unknown): number =>
  (Array.isArray(input) ? input : []).filter(item => {
    const q = (item || {}) as Record<string, unknown>;
    return nonEmptyText(q.question ?? q.prompt) && nonEmptyText(q.answer);
  }).length;

const boardQuestionCount = (tool: GameTool): number => {
  const categories = (tool.config.categories || []) as Record<string, unknown>[];
  if (!Array.isArray(categories)) return 0;
  return categories.reduce((total, category) => {
    const questions = (category as Record<string, unknown>).questions;
    return total + (Array.isArray(questions) ? questions.length : 0);
  }, 0);
};

export function toolHasRealContent(project: Project, tool: GameTool): boolean {
  const config = (tool.config || {}) as Record<string, unknown>;
  switch (tool.type) {
    case "question-card":
      return questionPool(project, tool).length > 0 || nonEmptyText(config.text);
    case "blank-card":
      return listCards(tool).length > 0 || nonEmptyText(config.text);
    case "card-list":
      return savedListEntries(tool).length > 0 || listCards(tool).length > 0;
    case "trivia-list":
      return realQuestions(config.questions) > 0;
    case "trivia-board":
      return boardQuestionCount(tool) > 0;
    case "blank-board":
      return nonEmptyText(config.backgroundAssetKey)
        || (Array.isArray(config.backgroundAssetKeys) && config.backgroundAssetKeys.length > 0)
        || (Array.isArray(config.areas) && config.areas.length > 0);
    case "wheel": {
      const segments = nonEmptyStrings(config.segments);
      const stock = toolDefaults("wheel").segments as unknown;
      return segments.length > 0 && !sameValue(segments, stock);
    }
    case "dice":
      return nonEmptyText(config.artKey);
    case "random-picker":
      return pickerCards(project, tool).length > 0
        || nonEmptyStrings(config.segments).length > 0
        || nonEmptyStrings(config.items).length > 0;
    case "poll": {
      const stock = toolDefaults("poll");
      return nonEmptyStrings(config.options).length > 0
        && (!sameValue(config.question, stock.question) || !sameValue(nonEmptyStrings(config.options), stock.options));
    }
    case "plinko": {
      const stock = toolDefaults("plinko");
      return nonEmptyText(config.backgroundAssetKey)
        || nonEmptyText(config.artKey)
        || (nonEmptyStrings(config.slots).length > 0 && !sameValue(nonEmptyStrings(config.slots), stock.slots));
    }
    case "higher-lower": {
      const stock = toolDefaults("higher-lower");
      return (Array.isArray(config.cards) && config.cards.length > 0 && !sameValue(config.cards, stock.cards));
    }
    case "cliffhanger": {
      const stock = toolDefaults("cliffhanger");
      return (Array.isArray(config.items) && config.items.length > 0 && !sameValue(config.items, stock.items));
    }
    case "dj-deck":
      return deckTracks(project, tool).length > 0;
    case "sound-board":
      return cleanSoundPads(config.pads).length > 0;
    case "game-tool-list":
      return (Array.isArray(config.entries) && config.entries.length > 0)
        || (Array.isArray(config.items) && config.items.length > 0);
    case "countdown":
    case "coin-toss":
    case "bank":
    case "scoreboard":
    case "city-crime-scene":
      // Functional tools with no empty state: a timer, a coin, a bank,
      // a scoreboard, a case. Their settings ARE the tool.
      return true;
    default:
      return true;
  }
}

/** The project's tools that belong in the Library: real ones only. */
export function realProjectTools(project: Project): GameTool[] {
  return (project.gameTools || []).filter(tool => toolHasRealContent(project, tool));
}

/**
 * How much is actually in the Library — the number on the Library
 * button (Jessica, 2026-12-13: the button said "Library (0)" while
 * five template tools were filed in it, because it counted media
 * only). The count uses the drawer's exact definitions, so the button
 * and the Library itself can never disagree: every asset, every real
 * tool except YouTube links, every pool holding files, every scene
 * with clips. The Library in Imagine and Create holds only what was
 * created there plus what the user uploaded — so this is that total.
 */
export function libraryItemCount(project: Project): number {
  const media = (project.assets || []).length;
  const tools = realProjectTools(project).filter(tool => tool.type !== "youtube").length;
  const pools = (project.assetPools || []).filter(pool => (pool.assetKeys || []).length > 0).length;
  const scenes = (project.compositions || []).filter(scene => (scene.clips || []).length > 0).length;
  return media + tools + pools + scenes;
}
