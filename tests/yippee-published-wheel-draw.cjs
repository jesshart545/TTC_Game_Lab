const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');
const { cardTransition, freshCardState, cardPhase, isOverlayCardShowing } = load('lib/question-cards.ts');
const { yippeeWheelDrawTarget } = load('lib/yippee-wheel-draw.ts');

// Published-dashboard wheel draw (Yippee Ki Yay, Jessica,
// 2026-12-22): the wheel draw existed only in staging, so on the
// published dashboard the wheel spun but no draw happened and the
// host never learned what was drawn — for a clip category, the
// title she needs to search for on YouTube. The published
// dashboard now draws from the landed category's pool after a
// spin and shows the title in its status box, on the host's own
// browser, after their own spin. The title stays on the dashboard
// only, never the overlay.

const read = (f) => fs.readFileSync(f, 'utf8');
const published = read('app/published/[slug]/page.tsx');
const cardsRoute = read('app/api/live/[slug]/cards/route.ts');
const liveRoute = read('app/api/live/[slug]/route.ts');
const chanceTools = read('components/ChanceTools.tsx');
const useLiveCards = read('components/useLiveCards.ts');

function clipProject() {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'list-artist', type: 'card-list', name: 'Name That Artist (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'nta-001', text: "Say My Name – Destiny's Child (2000)", design: {} },
        { id: 'nta-002', text: 'Bye Bye Bye – NSYNC (2000)', design: {} },
        { id: 'nta-003', text: 'Ms. Jackson – Outkast (2000)', design: {} },
      ] } },
      { id: 'picker-artist', type: 'random-picker', name: 'Name That Artist', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-artist', dashboardOnly: true } },
    ],
    controls: [],
  };
}

// ---------- (1) draw-private on a clip picker: title, hidden, no-repeat ----------
// A wheel draw-private on the Name That Artist picker stages the
// drawn song on the dashboard only — cleared, phase hidden — so
// the overlay gate never renders it and the audience never sees
// the answer. A second draw gives a different title (no-repeat
// via used[]).
{
  const project = clipProject();
  const tool = project.gameTools.find((t) => t.id === 'picker-artist');
  const first = cardTransition(project, tool, freshCardState(), 'draw-private', Date.now(), () => 0);
  assert.equal(typeof first.question.question, 'string', 'draw-private returns a drawn title');
  assert(first.question.question.length > 0, 'the drawn title is not empty');
  assert.equal(first.cleared, true, 'a clip draw stays cleared — it never reaches the overlay');
  assert.equal(cardPhase(project, tool, first), 'hidden', 'a clip draw phase is hidden');
  assert.equal(isOverlayCardShowing(project, tool, first), false, 'the overlay gate never renders a clip draw');
  const second = cardTransition(project, tool, first, 'draw-private', Date.now(), () => 0);
  assert.notEqual(second.question.question, first.question.question, 'a second draw gives a different title (no-repeat)');
  assert.equal(second.cleared, true, 'the second clip draw also stays cleared');
}

// ---------- (2) The wheel draw maps a clip landing to its picker ----------
// The published draw uses the same target mapping as staging:
// NAME THAT ARTIST lands on the Name That Artist picker with a
// private draw, and the target is flagged as a clip category so
// the status line carries the title.
{
  const project = clipProject();
  const target = yippeeWheelDrawTarget(project, 'NAME THAT ARTIST');
  assert.equal(target.tool.id, 'picker-artist', 'NAME THAT ARTIST draws from the Name That Artist picker');
  assert.equal(target.action, 'draw-private', 'a clip category is drawn privately');
  assert.equal(target.clip, true, 'Name That Artist is a clip category');
  assert.equal(target.category, 'Name That Artist', 'the status line names the Name That Artist category');
}

// ---------- (3) The cards API accepts the private draws ----------
// The published dashboard calls draw-private / draw-stage through
// the live cards API. A regular draw would show the title on the
// overlay — wrong — so the private actions must be accepted.
{
  assert(cardsRoute.includes("'draw-private'"), 'the cards API accepts draw-private');
  assert(cardsRoute.includes("'draw-stage'"), 'the cards API accepts draw-stage');
}

// ---------- (4) The live control POST returns the wheel outcomes ----------
// The published dashboard learns the landed segment in the same
// round-trip as the spin — the POST response carries the outcomes,
// so no extra poll and no staging state are needed.
{
  assert(liveRoute.includes('outcomes'), 'the live control POST returns the outcomes');
  assert(/return NextResponse\.json\(\{\s*ok:\s*true,\s*id:[^}]*outcomes[^}]*\}\)/.test(liveRoute), 'the control POST response includes the outcomes');
}

// ---------- (5) useLiveCards.command returns the drawn state ----------
// The dashboard reads the drawn title from the draw call's
// returned state. Callers that ignore the return value are
// unaffected.
{
  assert(useLiveCards.includes('return data.state as CardState'), 'useLiveCards.command returns the card state');
}

// ---------- (6) The published dashboard draws after a spin and shows the title ----------
// The draw runs after the wheel SPIN (per-press step index 1),
// never on the show (step 0) — drawing on the show would consume
// a pool item for a category the wheel never landed on. The status
// line carries the title for a clip category, and falls back to
// the category alone with no error text when the draw fails.
{
  assert(published.includes("sequenceNextIndex(project, control, sequenceProgress) === 1"), 'the published draw is gated on the spin step (index 1)');
  assert(published.includes('yippeeWheelDrawTarget(project, landed)'), 'the published dashboard maps the landed segment to its draw target');
  assert(published.includes('cards.command(target.tool.id, target.action)'), 'the published dashboard draws through the live cards API');
  assert(published.includes('`Wheel → ${target.category} → ${title}`'), 'the status line shows the clip title after a spin');
  assert(published.includes('`Wheel → ${target.category}`'), 'the status line falls back to the category alone');
  // The draw failure path sets only the category — no error text
  // ever reaches the dashboard status box.
  const drawBlock = published.slice(published.indexOf('yippeeWheelDrawTarget(project, landed)'));
  assert(drawBlock.includes('catch {'), 'a failed draw is caught');
  assert(!/setStatus\([^)]*error/i.test(drawBlock.slice(0, drawBlock.indexOf('} else {'))), 'a failed draw sets no error text on the dashboard');
  assert(published.includes('<p role="status" className="dash-screen">{status}</p>'), 'the title goes in the existing status box');
}

// ---------- (7) The Overlay URL section is gone from the published dashboard ----------
// Jessica, 2026-12-22: the host already has the overlay link from
// the builder, so the section showing it again on the dashboard
// is redundant and wastes space.
{
  assert(!published.includes('<h2>Overlay URL</h2>'), 'the published dashboard has no Overlay URL section');
  assert(!published.includes('Use this URL as the browser source'), 'the published dashboard has no browser-source instruction');
}

// ---------- (8) The web search is at the very bottom of the published dashboard ----------
// Jessica, 2026-12-22: the web search goes to the very bottom.
// The game controls stay up top with no scrolling; the search is
// not a during-game control, so it goes last — open, not docked
// in the header.
{
  assert(!published.includes('<GoogleSearch slug={slug} hostKey={hostKey} docked/>'), 'the web search is not docked in the header');
  assert(published.includes('<GoogleSearch slug={slug} hostKey={hostKey}/>'), 'the web search renders at the bottom');
  const searchAt = published.lastIndexOf('<GoogleSearch slug={slug} hostKey={hostKey}/>');
  const triviaAt = published.indexOf('published-trivia-grid');
  assert(searchAt > triviaAt, 'the web search sits below the trivia section, at the very bottom');
  assert(published.trimEnd().endsWith('</main>;') || published.includes('<GoogleSearch slug={slug} hostKey={hostKey}/></main>;'), 'the web search is the last thing on the dashboard');
}

// ---------- (9) The wheel shows no landing readout on the overlay ----------
// Jessica, 2026-12-22: after a spin the wheel shows no white text
// below it — no result name, no "LANDED CATEGORY" line. The
// winning segment is still highlighted on the disc itself.
{
  assert(!chanceTools.includes('LANDED CATEGORY'), 'the wheel renders no LANDED CATEGORY text');
  assert(!chanceTools.includes("progress<1?'Spinning…':result"), 'the wheel status does not show the result after landing');
  assert(chanceTools.includes("progress<1?'Spinning…':''"), 'the wheel status is empty after landing');
  assert(chanceTools.includes('Total spins: {spinCount}'), 'the spin counter stays');
}

console.log('PASS: yippee-published-wheel-draw');
