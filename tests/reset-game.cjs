// Reset game wiring: the dashboard Reset game button must return the overlay
// and every tool to the opening of the live, on both the draft (Build Space)
// and published surfaces, touching runtime state only — and it must NEVER
// ask about or touch the wheel (Jessica, 2026-12-20): the wheel is set the
// way it is going to be set, period. The staging dashboard controls the
// staging overlay; the published dashboard controls the published overlay.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

// Runtime hook: one reset that clears shown runs, the changed background,
// timers/coins/trivia counters, and every card/info tool back to a new game.
const runtime = read('components/RuntimeActionLayers.tsx');
assert(runtime.includes('const resetGame=useCallback('), 'runtime exposes resetGame');
assert(runtime.includes('setRuns([]);setBackgroundKey(null)'), 'reset clears runs and background');
assert(runtime.includes("cardTransition(p,tool,cardRef.current[tool.id]||freshCardState(),'new-game',Date.now())"), 'reset restarts every card/info tool');
assert(/return \{[^}]*\bresetGame\b[^}]*\}/.test(runtime), 'resetGame is returned from the hook');

// Draft: Build Space dashboard carries the button with an inline confirm,
// and the project page wires it to the runtime plus the YouTube stop.
// No wheel question anywhere: no checkbox, no wipe choice, no restore.
const buildSpace = read('components/BuildSpace.tsx');
assert(buildSpace.includes('onResetGame?:()=>void'), 'BuildSpace accepts onResetGame with no wheel choice');
assert(buildSpace.includes('>Reset game</button>'), 'BuildSpace renders the Reset game button');
assert(buildSpace.includes('Reset the whole game to its opening?'), 'BuildSpace confirms before resetting');
assert(buildSpace.includes('Yes, reset game') && buildSpace.includes('Keep playing'), 'BuildSpace confirm offers both choices');
assert(!buildSpace.includes('Also put the wheel categories back'), 'BuildSpace never asks about the wheel');
assert(!buildSpace.includes('resetWipe'), 'BuildSpace carries no wheel-wipe state');
assert(buildSpace.includes('onResetGame()'), 'BuildSpace calls the reset with no wheel argument');
const stageReview = read('components/StageReview.tsx');
assert(stageReview.includes('onResetGame?: () => void;'), 'StageReview accepts onResetGame with no wheel choice');
assert(!stageReview.includes('Also put the wheel categories back'), 'StageReview never asks about the wheel');
assert(!stageReview.includes('resetWipe'), 'StageReview carries no wheel-wipe state');
assert(stageReview.includes('onResetGame()'), 'StageReview calls the reset with no wheel argument');
const page = read('app/project/[id]/page.tsx');
assert(page.includes('onResetGame={resetDraftGame}'), 'project page passes the reset handler');
assert(page.includes('runtime.resetGame();'), 'draft reset calls the runtime reset');
assert(page.includes('previewYoutube({action:"stop"})'), 'draft reset stops the YouTube preview');
assert(page.includes('function resetDraftGame(){'), 'draft reset takes no wheel argument');
assert(!page.includes('builtWheels'), 'draft reset keeps no built-wheel snapshot to restore');
assert(page.includes('setLastWheelDraw(null)'), 'draft reset returns the status box to its starting state');

// Published: the live route performs the reset server-side (card tools to a
// new game + a reset event) and the init snapshot ignores pre-reset events.
// The reset also deletes every stored card row and every stored timer row,
// so a card no tool loop reaches — the stuck Pick Five card — can never
// survive it, and no stale running timer replays on the next load.
const route = read('app/api/live/[slug]/route.ts');
assert(route.includes('if(body.resetGame){'), 'live route handles resetGame posts');
assert(route.includes("changeCard(live.db,live.project,tool.id,'new-game')"), 'reset restarts published card tools server-side');
assert(route.includes("'reset-game','reset'"), 'reset records a reset event');
// The init snapshot filters every event family to after the latest
// reset — turn-scoped families (timers, clips, trivia questions,
// polls, coins) to after the latest turn reset, which is never
// earlier than the latest full reset, and game progress (used
// trivia, background, mute, opener) to after the latest full reset
// (Reset Turn, Jessica 2026-12-21: a stale timer or clip from
// before the turn must not replay on a fresh overlay load).
assert((route.match(/id > \$\{(resetId|turnId)\}/g) || []).length >= 8, 'init snapshot filters every event family to after the latest reset or turn reset');
assert(route.includes("event_type IN ('reset', 'reset-turn')"), 'the turn boundary covers resets and turn resets');
assert(route.includes('DELETE FROM live_cards WHERE project_id='), 'reset deletes every stored card row, not just the tools its loop reaches');
assert(route.includes('DELETE FROM live_timer_states WHERE project_id='), 'reset deletes every stored timer row');
assert(!route.includes("payload->>'wipe'"), 'no reset boundary anywhere reads a wheel wipe');
assert(!route.includes('wipeEdits'), 'the reset carries no wheel-wipe choice');
assert((route.match(/event_type='wheel-slots'[^`]*id>/g) || []).length === 0, 'wheel slot reads have no reset boundary — a reset never touches wheel categories');

// Published overlay clears its local state when the reset event arrives.
const overlay = read('app/published/[slug]/overlay/page.tsx');
assert(overlay.includes('event.type === "reset"'), 'published overlay handles reset events');
assert(overlay.includes('setYoutubeState(null)'), 'published overlay hides YouTube on reset');
assert(!overlay.includes('activePackage'), 'published overlay carries no dead composition package state');

// Published dashboard carries the same button, confirm, and post —
// with no wheel question and no wipe choice.
const dashboard = read('app/published/[slug]/page.tsx');
assert(dashboard.includes('await post({ resetGame: true });'), 'published dashboard posts the reset with no wheel choice');
assert(dashboard.includes('>Reset game</button>'), 'published dashboard renders the Reset game button');
assert(dashboard.includes('Reset the whole game to its opening?'), 'published dashboard confirms before resetting');
assert(dashboard.includes('Game reset. The overlay and every tool are back to the opening of the live.'), 'published dashboard reports the reset');
assert(!dashboard.includes('Also put the wheel categories back'), 'published confirm never asks about the wheel');
assert(!dashboard.includes('resetWipe') && !dashboard.includes('wipeEdits'), 'published dashboard carries no wheel-wipe state');

console.log('reset-game: all assertions passed');
