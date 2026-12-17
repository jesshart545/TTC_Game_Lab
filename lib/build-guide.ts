import type { Project, ProjectEvent } from './project';
import { assetPlaced } from './asset-filing';
import { mediaKind } from './board-design';
import { toolHasRealContent } from './tool-content';

export const additionTypes = [
  { id: 'image', label: 'Images & logos', help: 'Choose an image, position it on the overlay, then name its Show and Hide buttons.' },
  { id: 'video', label: 'Video & animation', help: 'Choose a clip, set its size and playback, then connect Play and Stop buttons.' },
  { id: 'audio', label: 'Music, voices & sounds', help: 'Choose audio, set its volume and looping, then connect Play and Stop buttons. Audio has no visible overlay item.' },
  { id: 'question-card', label: 'Question & answer cards', help: 'Choose cards and their question pool, design both faces, then connect the one Question Card button — press it to draw a question, press again to reveal the answer, press once more to clear the card.' },
  { id: 'blank-card', label: 'Text cards', help: 'Choose a card, set its text and appearance, then connect Show and Clear buttons.' },
  { id: 'wheel', label: 'Wheels', help: 'Choose a wheel, review its choices and placement, then connect Spin and Hide buttons.' },
  { id: 'random-picker', label: 'Random pickers', help: 'Choose an image pool or a saved card list. One button draws an unused item at random, then removes it. No repeats during a game.' },
  { id: 'coin-toss', label: 'Coin Toss', help: 'Choose a coin, customize its look and placement, then use Flip and Hide. Each flip randomly lands on Heads or Tails.' },
  { id: 'dice', label: 'Dice', help: 'Choose dice, review the settings and placement, then connect Roll and Hide buttons.' },
  { id: 'plinko', label: 'Plinko', help: 'Choose a Plinko board, set the prize slots and peg rows, then connect Drop and Hide buttons. Each drop lands in a random slot.' },
  { id: 'higher-lower', label: 'Higher or Lower', help: 'Draw cards and guess whether the next card is higher or lower. Connect Draw, Higher, Lower and Hide buttons.' },
  { id: 'cliffhanger', label: 'Cliffhanger', help: 'Price-is-Right style mountain climber. Guess item prices; each dollar off moves the climber closer to the cliff. 25 steps and he falls!' },
  { id: 'countdown', label: 'Timers', help: 'Choose a standalone timer, set its duration and look, then connect its host controls.' },
  { id: 'poll', label: 'Polls', help: 'Choose a poll, review its options and placement, then connect Show and Hide buttons.' },
  { id: 'sound-board', label: 'Sound Board', help: 'Add a grid of sound pads — intros, stings, applause, effects. Tap a pad on your dashboard and the audience hears the sound from the overlay.' },
  { id: 'dj-deck', label: 'DJ Deck', help: 'Add a deck that plays your own music from the dashboard — play, pause, skip, and merge one song into the next with a crossfade.' },
  {id:'scoreboard',label:'Scoreboard',help:'Add players or teams, choose a look, then test showing the scores and changing points.'},
  {id:'game-tool-list',label:'TikTok gift guide',help:'Add gift names or pictures and explain each game action. This guide displays the rules; the host performs the action.'},
  { id: 'youtube', label: 'YouTube search', help: 'Add a private YouTube search panel to your host dashboard. Search for videos during the game, choose a clip, then send it to the overlay when you are ready. Only the chosen video appears on the overlay; search stays private.' },
  { id: 'composition', label: 'Composed scenes', help: 'Choose a scene made in Asset Composer, set its placement, then connect Play and Stop buttons.' },
] as const;
export type AdditionType = typeof additionTypes[number]['id'];
export type BuildCreation = { kind: 'asset'|'tool'|'composition'; id: string; name: string };
/** Whether the project already has a finished sound board — a board
 * with pads, i.e. real content (lib/tool-content). Jessica,
 * 2026-12-17: the "Create sound board" button is temporary (a
 * stopgap while Jewel is down) and must not linger once the board
 * is in place, or a creator could make a second board by accident.
 * An empty board (no pads yet) is not finished, so the button stays
 * until the board is filled. */
export function hasFinishedSoundBoard(project: Project): boolean {
  return project.gameTools.some(t => t.type === 'sound-board' && toolHasRealContent(project, t));
}
/** The addition types a project may still add in Set the Stage.
 * Sound Board drops out once the project already has a finished
 * board; every other type is unchanged, and a project with no board
 * still gets it. */
export function availableAdditionTypes(project: Project) {
  return additionTypes.filter(t => t.id !== 'sound-board' || !hasFinishedSoundBoard(project));
}
export function creationsForType(project: Project, type: AdditionType): BuildCreation[] {
  if (type === 'image' || type === 'video' || type === 'audio') return project.assets
    .filter(a => mediaKind(a) === type && !(a.role === 'background' && assetPlaced(a)))
    .map(a => ({ kind: 'asset', id: a.storageKey || a.name, name: a.name }));
  if (type === 'composition') return (project.compositions || []).filter(c => (c.clips || []).length > 0).map(c => ({ kind: 'composition', id: c.id, name: c.name }));
  return project.gameTools.filter(t => t.enabled && t.type === type && toolHasRealContent(project, t)).map(t => ({ kind: 'tool', id: t.id, name: t.name }));
}
export function creationControls(project: Project, creation: BuildCreation): ProjectEvent[] {
  const matches=(c:ProjectEvent)=>creation.kind === 'asset' ? c.action === `asset.show.${creation.id}`
    : creation.kind === 'composition' ? c.action === `composition.play.${creation.id}`
    : c.toolIds?.includes(creation.id) || c.action === `tool.${creation.id}` || c.action.startsWith('cards.') && c.action.endsWith(`.${creation.id}`);
  const visible=project.controls.filter(c=>!c.sequenceOnly);
  const primary = visible.filter(c=>matches(c)||c.action==='sequence'&&c.chain?.some(step=>{const action=project.controls.find(item=>item.id===step.refId);return !!action&&matches(action);}));
  const ids = new Set(primary.map(c => c.id));
  return visible.filter(c => ids.has(c.id) || c.action.startsWith('result.hide.') && ids.has(c.action.slice(12)));
}
