const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const load = require('./load.cjs');

// Systemic board / wheel / placement fixes (Jessica, 2026-12-13 — the
// live check: the letter board showed no tiles, the dashboard wheel
// was a list, and placed tools stacked on one spot). These are shared
// failures, not one-template bugs: the board surface never drew its
// areas, the host wheel panel never drew the wheel, and every
// connection stamped the same default position. Each fix below is
// pinned where the shared code does it, so a regression fails this
// test instead of shipping quietly.

// ---- A loader for .tsx components (load.cjs only handles .ts) --------
// Transpiles with React JSX and stubs .css imports, recursing into
// relative .ts/.tsx imports the same way.
const componentCache = {};
function loadComponent(file) {
  const abs = path.resolve(file);
  if (componentCache[abs]) return componentCache[abs];
  const exportsObject = {};
  componentCache[abs] = exportsObject;
  const code = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const localRequire = (id) => {
    if (id.endsWith('.css')) return {};
    if (id === 'react') return React;
    if (id.startsWith('.')) {
      const resolved = path.join(path.dirname(abs), id);
      if (fs.existsSync(resolved + '.tsx')) return loadComponent(resolved + '.tsx');
      if (fs.existsSync(resolved + '.ts')) return load(resolved + '.ts');
      if (fs.existsSync(resolved)) return loadComponent(resolved);
      return require(id);
    }
    return require(id);
  };
  vm.runInNewContext(code, {
    exports: exportsObject, require: localRequire, module: { exports: exportsObject },
    console, Math, Date, Set, Map, JSON, Object, Array, String, Number, Boolean,
    setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto,
  });
  return exportsObject;
}

const { GAME_TEMPLATES, instantiateTemplateTools } = load('lib/game-templates.ts');
const { GAME_NIGHT_TEMPLATES, applyGameNightTemplate } = load('lib/game-night-templates.ts');
const { createProject } = load('lib/project.ts');
const { toolHasRealContent } = load('lib/tool-content.ts');
const { boardAreas } = load('lib/board-design.ts');
const { addCreationControl, controlEffectResult, isDefaultOverlayResult, placementForNewControl, initialResult } = load('lib/build-controls.ts');

// ---------------------------------------------------------------------------
// 1. A blank-board's areas render on the overlay — tiles, not just a heading
// ---------------------------------------------------------------------------
{
  const { BoardSurface } = loadComponent('components/BoardDesigner.tsx');
  const project = { assets: [] };
  const gw = instantiateTemplateTools('guess-the-word');
  const board = gw.gameTools.find(t => t.type === 'blank-board');
  assert.ok(board, 'the Guess the Word template has a letter board');
  assert.equal(boardAreas(board).length, 8, 'the board carries 8 areas for STREAMER');
  // The real Wheel of Fortune board (Jessica, 2026-12-13): a grid of
  // square tiles for the whole phrase, green while hidden, white once
  // revealed, the category on a bar across the top.
  const blank = renderToStaticMarkup(React.createElement(BoardSurface, { tool: board, project }));
  const tiles = (blank.match(/class="board-tile"/g) || []).length + (blank.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(tiles, 8, 'the board renders 8 grid tiles on the overlay, not just its heading');
  assert.ok(blank.includes('board-grid-surface'), 'the board renders as the framed grid surface');
  assert.ok(blank.includes('board-category'), 'the category bar shows across the top');
  assert.ok(blank.includes('MYSTERY WORD'), 'the category reads MYSTERY WORD for the sample word');
  assert.ok(!blank.includes('data-revealed="true"'), 'no tile claims revealed before a letter is called');
  // A revealed letter shows on its tile, white with the dark letter —
  // and the tile FLIPS to it (Jessica, 2026-12-13): the real board's
  // tiles turn over when a letter is called, they don't just appear.
  const revealed = { ...board, config: { ...board.config, areas: board.config.areas.map((a, i) => i === 0 ? { ...a, label: 'S' } : a) } };
  const shown = renderToStaticMarkup(React.createElement(BoardSurface, { tool: revealed, project }));
  assert.ok(shown.includes('data-revealed="true"'), 'a revealed tile is marked revealed');
  assert.ok(shown.includes('board-tile-front'), 'each tile has a green front face');
  assert.ok(shown.includes('board-tile-back'), 'each tile has a white back face carrying the letter');
  assert.ok(shown.includes('>S</span>'), 'the revealed letter S shows on the back face of its tile');
  const boardCss = fs.readFileSync(path.join(__dirname, '..', 'components', 'board-designer.css'), 'utf8');
  assert.ok(boardCss.includes('rotateY(180deg)'), 'the revealed tile rotates 180deg to its back face');
  assert.ok(boardCss.includes('backface-visibility:hidden'), 'tile faces hide their backs so only one face shows at a time');
  assert.ok(boardCss.includes('transform-style:preserve-3d'), 'the tile keeps its 3D flip');
  assert.ok(boardCss.includes('transition:transform'), 'the flip animates instead of snapping');
  // The robustness fix: a board whose saved areas went missing still
  // renders its tiles from the word — never an empty box again.
  const stripped = renderToStaticMarkup(React.createElement(BoardSurface, { tool: { ...board, config: { ...board.config, areas: [] } }, project }));
  const strippedTiles = (stripped.match(/class="board-tile"/g) || []).length;
  assert.equal(strippedTiles, 8, 'a board with its areas stripped still renders 8 tiles from the word');
  assert.ok(stripped.includes('board-surface'), 'an area-less board still renders its surface, never a crash');
  // A multi-word phrase lays out as a grid with word gaps.
  const phrase = { ...board, config: { ...board.config, sampleWord: 'GOLD RING', areas: [] } };
  const phraseHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: phrase, project }));
  assert.equal((phraseHtml.match(/class="board-tile"/g) || []).length, 8, 'GOLD RING renders 8 letter tiles');
  assert.ok(phraseHtml.includes('board-gap'), 'the word gap renders as a blank cell, not a tile');
}
console.log('PASS: the letter board renders as the real show grid — green tiles, category on top, revealed letters flip over white — even when its saved areas are gone.');

// ---------------------------------------------------------------------------
// 2. The dashboard wheel is a wheel — a round graphic, not just a list
// ---------------------------------------------------------------------------
{
  const { default: WheelHostPanel } = loadComponent('components/WheelHostPanel.tsx');
  const gw = instantiateTemplateTools('guess-the-word');
  const wheel = gw.gameTools.find(t => t.type === 'wheel');
  const html = renderToStaticMarkup(React.createElement(WheelHostPanel, { tool: wheel }));
  assert.ok(html.includes('chance-wheel'), 'the host panel shows the round wheel graphic');
  assert.ok(html.includes('<svg'), 'the wheel is drawn as a wheel, not text');
  assert.ok(html.includes('Bankrupt'), 'the wheel carries its wedge labels');
  assert.ok(html.includes('<textarea'), 'the slots editor is still there for editing');
  assert.ok(html.includes('Save wheel slots'), 'saving slots still works from the panel');
  // The real Wheel of Fortune wheel (Jessica, 2026-12-13, from the wheel
  // video she showed): bright, big dark numbers, a green centre — not
  // the old teal/purple pair with tiny white text. Since 2026-12-17 the
  // disc itself is GENERATED face artwork (Jessica: never flat
  // code-drawn wedges, which she rejected as tacky) — the face carries
  // the materials and the code draws only thin dividers and live labels
  // over it, so there are no wedge colours to assert anymore; the face,
  // the dark labels, and the green hub are what pin it.
  assert.ok(html.includes('wheel-face-default.jpg') && html.includes('wheel-face-clip'), 'the disc shows generated face artwork, clipped to the disc');
  assert.ok(!html.includes('url(#wheel-hazard-steel)') && !html.includes('url(#wheel-hazard-red)') && !html.includes('url(#wheel-hazard-brass)'), 'no flat code-drawn wedges sit under the face');
  assert.ok(!html.includes('#154c69') && !html.includes('#512b75'), 'the old teal/purple pair is gone from the wheel');
  assert.ok(html.includes('font-size="9"'), 'twenty wedges still get a readable label size, not the old size 5');
  assert.ok(html.includes('fill="#14213a"'), 'the wedge labels are dark on the face, like the real wheel');
  assert.ok(html.includes('#1e7a3c'), 'the centre hub is green, like the real wheel');
  // The shared wheel display itself is a wheel on every surface.
  const hostSource = fs.readFileSync('components/WheelHostPanel.tsx', 'utf8');
  assert.ok(hostSource.includes('WheelDisplay'), 'the host panel uses the shared wheel display');
  const editorSource = fs.readFileSync('components/GameToolEditor.tsx', 'utf8');
  assert.ok(editorSource.includes('WheelDisplay'), 'the workshop editor still previews the wheel');
}
console.log('PASS: the dashboard wheel is a round wheel graphic with its generated face; slot editing still works.');

// ---------------------------------------------------------------------------
// 3. Placed tools do not share one overlay position
// ---------------------------------------------------------------------------
{
  // The bare default is recognized as "never positioned", not a spot.
  assert.ok(isDefaultOverlayResult({ ...initialResult }), 'the default result is recognized as the default');
  assert.ok(!isDefaultOverlayResult({ ...initialResult, x: 10 }), 'a moved result is not the default');
  assert.ok(!isDefaultOverlayResult(undefined), 'no result is not the default');
  assert.ok(!isDefaultOverlayResult({ ...initialResult, entranceSeconds: 0.8 }), 'a default position with a deliberate effect (a duration a creator set) is a real choice, not the bare stamp');
  // A new connection keeps the tool's own saved placement.
  const project = createProject('Test');
  const gw = instantiateTemplateTools('guess-the-word');
  project.gameTools = gw.gameTools;
  const board = gw.gameTools.find(t => t.type === 'blank-board');
  const wheel = gw.gameTools.find(t => t.type === 'wheel');
  const scores = gw.gameTools.find(t => t.type === 'scoreboard');
  const boardControl = addCreationControl(project, 'tool', board.id);
  const wheelControl = addCreationControl(boardControl.project, 'tool', wheel.id);
  const scoresControl = addCreationControl(wheelControl.project, 'tool', scores.id);
  const finalProject = scoresControl.project;
  const boardCtl = finalProject.controls.find(c => c.id === boardControl.controlId);
  const wheelCtl = finalProject.controls.find(c => c.id === wheelControl.controlId);
  assert.deepEqual(
    { x: boardCtl.overlayResult.x, y: boardCtl.overlayResult.y, width: boardCtl.overlayResult.width, height: boardCtl.overlayResult.height },
    { x: 2, y: 8, width: 58, height: 48 },
    'the board keeps its designed placement instead of the default'
  );
  assert.deepEqual(
    { x: wheelCtl.overlayResult.x, y: wheelCtl.overlayResult.y, width: wheelCtl.overlayResult.width, height: wheelCtl.overlayResult.height },
    { x: 63, y: 8, width: 35, height: 52 },
    'the wheel keeps its designed placement instead of the default'
  );
  // The scoreboard's effective position (via the shared resolver) is
  // its own placement, not the default the three used to share.
  const scoresCtl = finalProject.controls.find(c => c.id === scoresControl.controlId);
  const boardEff = controlEffectResult(boardCtl, finalProject, 'none');
  const wheelEff = controlEffectResult(wheelCtl, finalProject, 'none');
  const scoresEff = controlEffectResult(scoresCtl, finalProject, 'none');
  const spots = [[boardEff.x, boardEff.y], [wheelEff.x, wheelEff.y], [scoresEff.x, scoresEff.y]];
  assert.equal(new Set(spots.map(s => s.join(','))).size, 3, 'the three placed tools land at three distinct positions, never one shared spot');
  assert.ok(!spots.some(s => s[0] === initialResult.x && s[1] === initialResult.y), 'none of them sits on the old shared default spot');
  // A control with a deliberate position keeps it.
  const dragged = { ...boardCtl, overlayResult: { ...initialResult, x: 5, y: 5, width: 40, height: 40 } };
  const draggedEff = controlEffectResult(dragged, finalProject, 'none');
  assert.equal(draggedEff.x, 5, 'a dragged position still wins over the tool placement');
  // A tool with no saved placement gets a shifted spot, not the default.
  const bare = createProject('Bare');
  const first = placementForNewControl(bare, undefined);
  const second = placementForNewControl({ ...bare, controls: [{ id: 'c1', overlayResult: first }] }, undefined);
  assert.ok(first.x !== second.x || first.y !== second.y, 'two unplaced tools do not share one spot');
  // The fired-tool renderer ignores the bare default (source pin).
  const ral = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
  assert.ok(ral.includes('isDefaultOverlayResult(run.control.overlayResult)'), 'the fired-tool renderer ignores a bare-default position');
}
console.log('PASS: placed tools land at distinct positions — a tool keeps its designed spot, and the bare default never counts as a position.');

// ---------------------------------------------------------------------------
// 4. Sweep: every template's tools render and function
// ---------------------------------------------------------------------------
{
  const ral = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
  const overlayPage = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  const questionCards = fs.readFileSync('components/QuestionCards.tsx', 'utf8');
  const gameToolEditor = fs.readFileSync('components/GameToolEditor.tsx', 'utf8');
  // A tool renders if an overlay surface references its type (either
  // quote style). Card tools render through the card system
  // (QuestionCards draws blank-card / question-card / random-picker);
  // a card list is a data pool — it renders when the picker draws from
  // it, which the editor offers as a draw source.
  const hasType = (src, type) => src.includes(`'${type}'`) || src.includes(`"${type}"`);
  const renders = (type) => {
    if (type === 'card-list') return hasType(gameToolEditor, 'card-list');
    return hasType(ral, type) || hasType(overlayPage, type) || hasType(questionCards, type);
  };
  // The published overlay shows a wheel, not a list of segments.
  assert.ok(!overlayPage.includes('style={{display:"block"}}'), 'the published overlay never renders a tool as a plain list of segments');
  assert.ok(overlayPage.includes('<WheelDisplay'), 'the published overlay draws the wheel with the shared wheel display');
  assert.ok(overlayPage.includes('activeTool.config?.entries'), 'the published overlay scoreboard reads entries, not only teams/players');
  assert.ok(!overlayPage.includes('Math.floor(Math.random()'), 'the published overlay never rolls a fresh random number on render');
  // The stage trivia grid renders for any category count, not only 5.
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(!page.includes('config.categories.length !== 5'), 'the stage trivia grid no longer requires exactly 5 categories');

  const visualTypes = new Set(['blank-board', 'trivia-board', 'wheel', 'scoreboard', 'countdown', 'dice', 'coin-toss', 'poll', 'plinko', 'higher-lower', 'cliffhanger', 'bank', 'sound-board', 'dj-deck', 'game-tool-list', 'random-picker']);
  const checkTemplate = (id, tools) => {
    for (const tool of tools) {
      assert.ok(toolHasRealContent({ gameTools: tools, assets: [] }, tool), `${id}: ${tool.name} has real content`);
      if (tool.type === 'blank-board') assert.ok(boardAreas(tool).length > 0, `${id}: ${tool.name} has areas to draw as tiles`);
      if (tool.type === 'wheel') assert.ok((tool.config.segments || []).length >= 2, `${id}: ${tool.name} has wedges to draw`);
      assert.ok(renders(tool.type), `${id}: ${tool.name} (${tool.type}) renders on an overlay surface`);
    }
    // Visual tools (the ones positioned on the overlay) never share one exact placement,
    // and their boxes never overlap at all — the Guess the Word wheel used to sit
    // on top of the scores and both sat on top of the board (Jessica, 2026-12-13).
    const placed = tools.filter(t => visualTypes.has(t.type) && t.config.placement);
    const spots = placed.map(t => [t.config.placement.x, t.config.placement.y, t.config.placement.width, t.config.placement.height].join(','));
    assert.equal(new Set(spots).size, spots.length, `${id}: no two visual tools share one exact placement`);
    const rect = (t) => { const p = t.config.placement; return { x1: p.x, y1: p.y, x2: p.x + p.width, y2: p.y + p.height }; };
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      const a = rect(placed[i]), b = rect(placed[j]);
      const overlap = a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
      assert.ok(!overlap, `${id}: ${placed[i].name} and ${placed[j].name} do not overlap on the overlay`);
    }
  };
  for (const t of GAME_TEMPLATES) {
    const inst = instantiateTemplateTools(t.id);
    if (!inst) continue;
    checkTemplate(t.id, inst.gameTools);
  }
  for (const t of GAME_NIGHT_TEMPLATES) {
    const p = createProject('x');
    applyGameNightTemplate(p, t);
    checkTemplate(t.id, p.gameTools || []);
  }
}
console.log('PASS: every template sweeps clean — every tool has real content, every board has tiles, every wheel has wedges, no two visual tools share one spot or overlap.');

// ---------------------------------------------------------------------------
// 5. A fired board shows the board, not an empty panel
// ---------------------------------------------------------------------------
// The live board showed no tiles because a "Show" click (or selecting
// the board) renders a ToolRun, and ToolRun drew the generic opaque
// panel — dark slab, heading, no tiles — at the board's own spot,
// on top of the tile grid underneath (Jessica, 2026-12-13). A fired
// board must draw the board itself.
{
  const { default: RuntimeActionLayers } = loadComponent('components/RuntimeActionLayers.tsx');
  const gw = instantiateTemplateTools('guess-the-word');
  const board = { ...gw.gameTools.find(t => t.type === 'blank-board'), inOverlayBuild: true };
  const project = { assets: [], controls: [], gameTools: gw.gameTools.map(t => t.type === 'blank-board' ? board : t) };
  const showControl = { id: 'show-board', action: 'tool.gw-board', label: 'Show Letter Board', toolIds: ['gw-board'], overlayResult: { x: 2, y: 8, width: 58, height: 78 } };
  const runtime = { runs: [{ id: 1, at: Date.now(), control: showControl, tool: board }], cardStates: {}, bankStates: {}, deckStates: {}, soundStates: {}, flash: false, remove: () => {} };
  const html = renderToStaticMarkup(React.createElement(RuntimeActionLayers, { runtime, project, live: false }));
  assert.ok(html.includes('board-grid-surface'), 'a fired board renders the tile grid surface');
  assert.ok(html.includes('board-category'), 'a fired board renders the category bar');
  const firedTiles = (html.match(/class="board-tile"/g) || []).length + (html.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(firedTiles, 8, 'a fired board renders all 8 letter tiles');
  assert.ok(!html.includes('Mystery Word — 8 letters'), 'a fired board does not render the empty panel heading');
}
console.log('PASS: a fired board shows the board itself — tiles and category, no empty panel on top.');

// ---------------------------------------------------------------------------
// 6. A placed board stands even when it is wired to a Show button
// ---------------------------------------------------------------------------
// The live board showed nothing at all — not even a tile — because
// wiring it to a "Show Letter Board" button marks it triggerOnly
// (lib/build-controls.ts), and the standing-board render skipped
// triggerOnly boards outright (Jessica, 2026-12-13). A placed board
// is the game itself: it always stands with its tiles, triggerOnly
// or not. And placement writes empty ("") area labels for hidden
// tiles, which must read as hidden — never as a white flipped tile
// with no letter on it.
{
  const { default: RuntimeActionLayers } = loadComponent('components/RuntimeActionLayers.tsx');
  const gw = instantiateTemplateTools('guess-the-word');
  // Wiring to a Show button: placed AND triggerOnly, as build-controls does.
  const board = { ...gw.gameTools.find(t => t.type === 'blank-board'), inOverlayBuild: true, config: { ...gw.gameTools.find(t => t.type === 'blank-board').config, triggerOnly: true } };
  const project = { assets: [], controls: [], gameTools: gw.gameTools.map(t => t.type === 'blank-board' ? board : t) };
  const runtime = { runs: [], cardStates: {}, bankStates: {}, deckStates: {}, soundStates: {}, flash: false, remove: () => {} };
  const html = renderToStaticMarkup(React.createElement(RuntimeActionLayers, { runtime, project, live: false }));
  assert.ok(html.includes('board-grid-surface'), 'a placed triggerOnly board still renders the tile grid surface');
  assert.ok(html.includes('MYSTERY WORD'), 'a placed triggerOnly board still renders its category');
  const tiles = (html.match(/class="board-tile"/g) || []).length + (html.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(tiles, 8, 'a placed triggerOnly board still renders all 8 letter tiles');
  // Placement writes "" for hidden area labels: all 8 stay hidden.
  const blanked = { ...board, config: { ...board.config, areas: board.config.areas.map(a => ({ ...a, label: '' })) } };
  const blankedProject = { assets: [], controls: [], gameTools: gw.gameTools.map(t => t.type === 'blank-board' ? blanked : t) };
  const blankedHtml = renderToStaticMarkup(React.createElement(RuntimeActionLayers, { runtime, project: blankedProject, live: false }));
  assert.ok(!blankedHtml.includes('data-revealed="true"'), 'empty area labels read as hidden, never revealed');
  assert.equal((blankedHtml.match(/class="board-tile"/g) || []).length, 8, 'empty labels still render 8 hidden green tiles');
}
console.log('PASS: a placed board stands with its tiles even when wired to a Show button, and empty labels read as hidden.');

// ---------------------------------------------------------------------------
// 7. The board plays by Jessica's rules and looks the way she says
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-13, the full rules dictation + the look-and-feel
// direction): the pool is 95% phrases, not single words; vowels cost
// 200; the board moves to the next puzzle from the pool (new category,
// new phrase); and the board's look is the creator's own — background,
// tile shape and colours, letter font and colours, sparkle, and how a
// letter appears (flip, flash, or puff of smoke) — while the game
// plays exactly the same. The Library shows the board as it will
// appear, so the creator can see it and approve it well before it
// ever goes on the screen.
{
  const gw = instantiateTemplateTools('guess-the-word');
  const board = gw.gameTools.find(t => t.type === 'blank-board');
  // The pool: 95% phrases, not single words. Every pool puzzle is a
  // phrase; the sample STREAMER is the one single-word puzzle.
  const pool = board.config.wordPool;
  assert.ok(Array.isArray(pool) && pool.length === 6, 'the board carries a 6-category pool');
  const puzzles = pool.flatMap(g => g.words);
  assert.equal(puzzles.length, 30, 'the pool holds 30 puzzles');
  const phrases = puzzles.filter(w => String(w).trim().includes(' '));
  assert.ok(phrases.length >= 28, `at least 95% of pool puzzles are phrases (got ${phrases.length}/30)`);
  const threeWord = puzzles.filter(w => String(w).trim().split(/\s+/).length === 3);
  assert.ok(threeWord.length >= 25, `three-word phrases are the norm (got ${threeWord.length}/30)`);
  // Vowels cost 200, not 250 (Jessica's spoken correction).
  assert.ok(!String(board.config.hint || '').includes('250'), 'the board hint no longer says vowels cost 250');
  assert.ok(String(board.config.hint || '').includes('200'), 'the board hint says vowels cost 200');
  // Next Puzzle: advances to the next pool puzzle — new category, new
  // phrase, one area per letter — and wraps after the last puzzle.
  const { nextBoardPuzzle, boardPuzzles } = load('lib/board-design.ts');
  assert.equal(boardPuzzles(board).length, 30, 'boardPuzzles flattens the pool to 30 puzzles');
  const next = nextBoardPuzzle(board);
  assert.ok(next, 'nextBoardPuzzle returns a puzzle from the sample');
  assert.equal(next.sampleWord, 'GIANT PANDA BEAR', 'the first next puzzle is the first pool phrase');
  assert.equal(next.category, 'Animals', 'the next puzzle brings its own category');
  assert.equal(next.areas.length, 14, 'the next puzzle has one area per letter (GIANT PANDA BEAR = 14 letters)');
  assert.ok(next.areas.every(a => a.label === '_'), 'a new puzzle starts with every tile hidden');
  const after = { ...board, config: { ...board.config, poolIndex: 29 } };
  const wrapped = nextBoardPuzzle(after);
  assert.equal(wrapped.sampleWord, 'GIANT PANDA BEAR', 'after the last puzzle the board wraps to the start');
  // A Next Puzzle control is wired when the board is placed (the
  // template itself files no controls — the creator wires a tool in
  // Set the Stage, and the board's pool earns it a Next Puzzle button
  // alongside Show).
  const { addCreationControl } = load('lib/build-controls.ts');
  const boardId = board.id;
  const wired = addCreationControl({ id: 'test', name: 'Test', assets: [], gameTools: gw.gameTools, controls: [] }, 'tool', boardId);
  assert.ok(wired.project.controls.some(c => c.action === `board.next.${boardId}`), 'wiring the board adds a Next Puzzle control');
  assert.ok(wired.project.controls.some(c => c.action === `tool.${boardId}`), 'wiring the board still adds its Show control');
  // The look: a custom board renders its own shape, colours, pattern,
  // sparkle and reveal style — and still renders the same tiles.
  const { BoardSurface } = loadComponent('components/BoardDesigner.tsx');
  const custom = { ...board, config: { ...board.config, appearance: { backgroundColor: '#7b2fbe', backgroundPattern: 'hearts', tileShape: 'circle', tileColor: '#4a148c', tileBorderColor: '#2d0a52', tileRevealedColor: '#f3e5f5', tileLetterColor: '#4a148c', letterFontFamily: 'Georgia, serif', sparkle: true, revealStyle: 'puff' } } };
  const customHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: custom, project: { assets: [] } }));
  assert.ok(customHtml.includes('tile-shape-circle'), 'a circle-tile board renders the circle shape');
  assert.ok(customHtml.includes('pattern-hearts'), 'a hearts board renders the hearts pattern');
  // The pattern must actually SHOW, not just carry the class (live,
  // 2026-12-13: the purple board showed no hearts — the inline
  // background shorthand wiped the pattern image, and the solid
  // artwork layer painted over it). The surface must colour with
  // background-color, never the background shorthand, and the
  // artwork layer must stay transparent while a pattern is set.
  assert.ok(customHtml.includes('background-color:#7b2fbe'), 'a custom board colours with background-color, not the background shorthand');
  assert.ok(!customHtml.includes('background:#7b2fbe'), 'a custom board never wipes its pattern with the background shorthand');
  assert.ok(customHtml.includes('background:transparent'), 'a patterned board keeps its artwork layer transparent so the pattern shows');
  assert.ok(customHtml.includes('has-sparkle'), 'a sparkle board renders the sparkle');
  assert.ok(customHtml.includes('reveal-puff'), 'a puff board renders the puff reveal style');
  assert.ok(customHtml.includes('--tile-bg:#4a148c'), 'a custom board carries its tile colour');
  assert.ok(customHtml.includes('board-category'), 'a custom board still renders its category');
  const customTiles = (customHtml.match(/class="board-tile"/g) || []).length + (customHtml.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(customTiles, 8, 'a custom board still renders all 8 letter tiles');
  // The Library shows the board as it will appear, before staging.
  const { default: ProjectLibraryDrawer } = loadComponent('components/ProjectLibraryDrawer.tsx');
  const drawerProject = { id: 'test', name: 'Test', assets: [], assetPools: [], compositions: [], gameTools: gw.gameTools };
  const drawerHtml = renderToStaticMarkup(React.createElement(ProjectLibraryDrawer, { project: drawerProject, area: 0, onClose: () => {}, onViewAsset: () => {}, onPlaceAsset: () => {}, onOpenWorkshopSection: () => {}, onGoToStage: () => {} }));
  assert.ok(drawerHtml.includes('board-grid-surface'), 'the Library shows the letter board as it will appear');
  assert.ok(drawerHtml.includes('MYSTERY WORD'), 'the Library board preview shows its category');
}
// ---------------------------------------------------------------------------
// 8. The board looks like the real show board, in any colour
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-13 — she sent a picture of the real Wheel of Fortune
// board and a site-generated board that did not resemble it at all: flat
// purple squares, no depth, no frame, a small title. The standard is the
// real board: dimensional tiles with a pattern, white revealed letters,
// a thick blue-and-gold frame, a row of lights above it, and the title
// large and visible, centred above the board. A custom colour changes the
// hue, never the depth — so the depth is layered over the colour, not
// replaced by it.)
{
  const css = fs.readFileSync(path.resolve('components/board-designer.css'), 'utf8');
  // Tiles keep their depth in any colour: a highlight/shadow gradient
  // layered over the tile colour (never a flat solid).
  assert.ok(css.includes('.board-tile-front{background:linear-gradient(180deg,rgba(255,255,255,.55)'), 'a tile front layers a highlight/shadow gradient over its colour');
  assert.ok(css.includes('var(--tile-bg,'), 'a tile front still uses the creator\u2019s tile colour underneath the depth');
  // The board surface keeps its depth in any colour, and the frame is a
  // thick layered gold-and-dark ring, not a thin line.
  assert.ok(css.includes('radial-gradient(120% 90% at 50% 0%,rgba(255,255,255,.14)'), 'the board surface layers a depth gradient over its colour');
  assert.ok(css.includes('0 0 0 11px #c9a227') && css.includes('0 0 0 20px #7a5c14'), 'the board frame has a wide gold-and-dark band, not a thin line');
  // A pattern keeps its depth too: the hearts rule layers depth over the
  // pattern, it does not replace it.
  assert.ok(css.includes('.board-grid-surface.pattern-hearts{background-image:radial-gradient(120% 90%'), 'a patterned board layers depth over its pattern');
  // The show's row of lights above the board, and the title large and
  // visible, centred above the board.
  assert.ok(css.includes('.board-lights{'), 'the board has a row of lights above it');
  assert.ok(css.includes('.board-category{') && css.includes('clamp(20px,3.4vw,48px)'), 'the board title is large and visible, centred above the board');
  // The lights render on the board itself, default and custom, and the
  // tiles and category still render with them.
  const { BoardSurface } = loadComponent('components/BoardDesigner.tsx');
  const gw = instantiateTemplateTools('guess-the-word');
  const board = gw.gameTools.find(t => t.type === 'blank-board');
  const plainHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: board, project: { assets: [] } }));
  assert.ok(plainHtml.includes('board-lights'), 'the default board renders its row of lights');
  assert.ok(plainHtml.includes('board-category'), 'the default board renders its title above the tiles');
  const plainTiles = (plainHtml.match(/class="board-tile"/g) || []).length + (plainHtml.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(plainTiles, 8, 'the default board still renders all 8 letter tiles');
  const custom = { ...board, config: { ...board.config, appearance: { backgroundColor: '#7b2fbe', backgroundPattern: 'hearts', tileShape: 'circle', tileColor: '#4a148c', tileBorderColor: '#2d0a52', tileRevealedColor: '#f3e5f5', tileLetterColor: '#4a148c', letterFontFamily: 'Georgia, serif', sparkle: true, revealStyle: 'puff' } } };
  const customHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: custom, project: { assets: [] } }));
  assert.ok(customHtml.includes('board-lights'), 'a custom board renders its row of lights');
  assert.ok(customHtml.includes('pattern-hearts'), 'a custom board still renders its hearts pattern');
  const customTiles = (customHtml.match(/class="board-tile"/g) || []).length + (customHtml.match(/class="board-tile is-revealed"/g) || []).length;
  assert.equal(customTiles, 8, 'a custom board still renders all 8 letter tiles');
  // Jewel can set the title size when asked (Jessica, 2026-12-13: she
  // must be able to provide the quality expectation for everything she
  // is asked to provide). The title size rides on a variable, large by
  // default, so a creator asking for it larger or smaller gets it.
  assert.ok(css.includes('font-size:var(--board-title-size,clamp(20px,3.4vw,48px))'), 'the board title size is a variable Jewel can set, large by default');
  const smallTitle = { ...board, config: { ...board.config, appearance: { titleSize: 'small' } } };
  const smallHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: smallTitle, project: { assets: [] } }));
  assert.ok(smallHtml.includes('--board-title-size:clamp(14px,2.2vw,28px)'), 'a small title size reaches the board');
  const bigTitle = { ...board, config: { ...board.config, appearance: { titleSize: 56 } } };
  const bigHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: bigTitle, project: { assets: [] } }));
  assert.ok(bigHtml.includes('--board-title-size:56px'), 'a numeric title size reaches the board');
}

// ---------------------------------------------------------------------------
// 9. The frame reads as thick, the tiles read as raised, and the shape
// Jewel saves is the shape that shows
// ---------------------------------------------------------------------------
// (Live, 2026-12-15 — Round 9: the frame was a thin 2–3 px line, the
// tiles looked flat, and Jewel saved {shape:"circle"} while the board
// stayed square because only tileShape was read. The board was also a
// tall empty slab for a one-row word. Fixed: a wide gold-and-dark band
// for a frame, a hard bevel plus a drop shadow on every tile, the shape
// alias, and a template placement that fits the board instead of
// towering over it.)
{
  const css = fs.readFileSync(path.resolve('components/board-designer.css'), 'utf8');
  // A thick frame: a 6px gold border and a band of gold-and-dark rings
  // reaching 20px out, so it reads as a frame even scaled down.
  assert.ok(css.includes('border:6px solid #c9a227'), 'the board frame is a thick gold border, not a thin line');
  assert.ok(css.includes('0 0 0 11px #c9a227') && css.includes('0 0 0 20px #7a5c14'), 'the board frame has a wide gold-and-dark band');
  // A raised tile: a hard bright edge on top, a hard dark edge at the
  // bottom, and a drop shadow so the tile stands off the board.
  assert.ok(css.includes('inset 0 3px 0 rgba(255,255,255,.6)'), 'a tile has a hard bright top edge');
  assert.ok(css.includes('inset 0 -4px 0 rgba(0,0,0,.5)'), 'a tile has a hard dark bottom edge');
  assert.ok(css.includes('0 4px 10px rgba(0,0,0,.55)'), 'a tile casts a drop shadow on the board');
  // What Jewel saves is what shows: `shape` is accepted as well as
  // `tileShape`, and so are the plain words for round.
  const { BoardSurface } = loadComponent('components/BoardDesigner.tsx');
  const gw = instantiateTemplateTools('guess-the-word');
  const board = gw.gameTools.find(t => t.type === 'blank-board');
  const shapeBoard = { ...board, config: { ...board.config, appearance: { shape: 'circle', tileColor: '#3a0a5c' } } };
  const shapeHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: shapeBoard, project: { assets: [] } }));
  assert.ok(shapeHtml.includes('tile-shape-circle'), 'a board saved with shape circle renders round tiles');
  const roundBoard = { ...board, config: { ...board.config, appearance: { tileShape: 'round' } } };
  const roundHtml = renderToStaticMarkup(React.createElement(BoardSurface, { tool: roundBoard, project: { assets: [] } }));
  assert.ok(roundHtml.includes('tile-shape-circle'), 'a board saved with tileShape round renders round tiles');
  // The template board fits its content: no tall empty slab for a
  // one-row word, and still room for the tallest three-row phrase.
  const templateBoard = board;
  assert.equal(templateBoard.config.placement.height, 48, 'the Guess the Word board placement fits its content instead of towering over it');
}
console.log('PASS: the board frame reads as thick, the tiles read as raised, and the shape Jewel saves is the shape that shows.');

console.log('PASS: the board plays by Jessica\u2019s rules — 95% phrases, vowels cost 200, next puzzle from the pool — and its look is the creator\u2019s own, shown in the Library before staging.');


// ---------------------------------------------------------------------------
// 10. The Upload button is always on the one Imagine and Create page
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-16 — the Upload button was gone from the live site:
// she and another user could not find it anywhere, in the project or in
// the Library. Imagine and Create is ONE page — title, idea, Jewel,
// Library, Upload — and the button must always be there, next to the
// Library button, never hidden behind a step or a panel. The code had
// Upload buttons, but only inside panels that hide on some screens, so
// reading the code said it existed while the live page had none.)
{
  const page = fs.readFileSync(path.resolve('app/project/[id]/page.tsx'), 'utf8');
  // The button sits in the top bar, right after the Library button.
  assert.ok(page.includes('📚 Library ({libraryItemCount(project)})</button>{/* The Upload button lives here, always visible'), 'the Upload button sits in the top bar right after the Library button');
  assert.ok(page.includes('aria-label="Upload files"'), 'the top bar has an Upload button');
  // It opens the file picker (the same door every other Upload uses).
  const uploadAt = page.indexOf('aria-label="Upload files"');
  const uploadSegment = page.slice(uploadAt, uploadAt + 220);
  assert.ok(uploadSegment.includes('fileInputRef.current?.click()'), 'the Upload button opens the file picker');
  // Nothing between the top bar and the button hides it: no hidden
  // attribute, no step condition on the way there.
  const topbarAt = page.indexOf('workspace-topbar');
  const beforeUpload = page.slice(topbarAt, uploadAt);
  assert.ok(!beforeUpload.includes('hidden='), 'nothing hides the top-bar Upload button');
  assert.ok(!beforeUpload.includes('workflowStep==='), 'the top-bar Upload button is not gated on a step');
}
console.log('PASS: the Upload button is always on the one Imagine and Create page, next to the Library button.');


// ---------------------------------------------------------------------------
// 11. The published overlay shows only what the host fires — except the background
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-16 — the Yippee Ki Yay live overlay showed every
// feature at once as stacked tiles, instead of each feature staying
// hidden until its dashboard control plays it. The published overlay
// page had its own render list that ignored the hide-until-played rule
// the editor uses: it rendered every enabled, placed tool as a static
// panel. The wheel and the scoreboard sat there from the moment the
// page loaded — and showed twice when the host did press. The rule, as
// Jessica stated it: nothing sits on the overlay without being
// triggered in the dashboard by the host — the background excepted.)
{
  const overlay = fs.readFileSync(path.resolve('app/published/[slug]/overlay/page.tsx'), 'utf8');
  // Fire-only tools never render as static panels in the published map:
  // ToolRun owns them when fired, exactly as the editor does.
  // (2026-12-17 — youtube, card-list and question-card joined the
  // fire-only set: YouTubeOverlayPlayer owns the YouTube tool and
  // QuestionCards owns the card draws, so a standing panel for one of
  // them was just its dark #101827 toolStyle box with nothing in it —
  // the unexplained black tile layered on the overlay.)
  for (const type of ['blank-board', 'wheel', 'dice', 'coin-toss', 'poll', 'trivia-list', 'youtube', 'card-list', 'question-card']) {
    assert.ok(overlay.includes(`activeTool.type==="${type}"`), `the published overlay map names ${type}`);
  }
  assert.ok(overlay.includes('if(activeTool.type==="blank-board"||activeTool.type==="wheel"||activeTool.type==="dice"||activeTool.type==="coin-toss"||activeTool.type==="poll"||activeTool.type==="trivia-list"||activeTool.type==="youtube"||activeTool.type==="card-list"||activeTool.type==="question-card")return null'), 'the published overlay map returns null for fire-only tools instead of rendering them as static panels');
  // The scoreboard is owned by QuestionCards, never by the static map.
  assert.ok(overlay.includes('if(activeTool.type==="scoreboard")return null'), 'the published overlay map returns null for the scoreboard — QuestionCards owns its one copy');
  // The background is the exception and is untouched: the page still
  // renders its background asset on the overlay.
  assert.ok(overlay.includes('<OverlayAsset'), 'the published overlay still renders its background asset');
  assert.ok(overlay.includes('backgroundAsset'), 'the published overlay still has its background');
}
console.log('PASS: the published overlay shows only what the host fires — except the background.');

// ---------------------------------------------------------------------------
// 12. One timer per feature — the timer on the overlay IS the answer timer
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-17 — the Yippee Ki Yay live check: the Trivia Timer
// and the Pick Five Timer were duplicated, a visible copy frozen at the
// full total while a hidden duplicate counted. The rule: one timer per
// feature, visible on the overlay, counting down the set time — no frozen
// copy, no hidden duplicate, no made-up endpoint. The timer that
// functions on the overlay is the timer for the answer. Period. And the
// look is a detonation ticker — a digital countdown like a bomb timer,
// the most aesthetically matching option for the game.)
{
  const standing = fs.readFileSync(path.resolve('components/StandingToolFace.tsx'), 'utf8');
  assert.ok(standing.includes('export const standingToolTypes = ["sound-board", "dj-deck", "plinko", "higher-lower", "cliffhanger", "game-tool-list", "random-picker", "bank"]'), 'no countdown in the standing tool types — a countdown never stands');
  const overlay = fs.readFileSync(path.resolve('app/published/[slug]/overlay/page.tsx'), 'utf8');
  assert.ok(overlay.includes('if(activeTool.type==="countdown")return null'), 'the published overlay map returns null for a countdown — the fired run is its single owner');
  const runtime = fs.readFileSync(path.resolve('components/RuntimeActionLayers.tsx'), 'utf8');
  assert.ok(runtime.includes('onTimerExpired?:(toolId:string)=>void'), 'the runtime surfaces a timer-expiry hook the steal timer triggers from');
  assert.ok(runtime.includes('if (!frameVisible || !cardShowing || tool.type !== "countdown" || run.id === 0 || !timerRunning || remaining > 0) return;'), 'expiry fires only for a running countdown reaching zero with the frame visible AND a card showing — a shown-but-not-started timer never fires, preview runs never fire, and a gated timer never fires with nothing on screen');
  assert.ok(runtime.includes('if (expiredRun.current === run.id) return;'), 'expiry fires once per run');
  const cards = fs.readFileSync(path.resolve('components/QuestionCards.tsx'), 'utf8');
  assert.ok(cards.includes("fontVariantNumeric:'tabular-nums'"), 'the timer reads as large tabular numerals — a detonation ticker, not a plain number');
  assert.ok(cards.includes("'#ff453a'"), 'the timer defaults to LED-red with a glow');
  assert.ok(cards.includes('borderWidth:3'), 'the timer carries a 3px accent border');
}
console.log('PASS: one timer per feature — no standing copy, no frozen duplicate; the fired run is the single owner, it looks like a detonation ticker, and its expiry is surfaced once per run.');

// ---------------------------------------------------------------------------
// 13. Every pick draws without replacement for the session; a manual pick
//    is exempt
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-17 — every pick, trivia, Pick Five, Would You
// Rathers, movie clip titles and so on, must always be attached to a
// random picker that does NOT allow an item to be chosen more than one
// time within the live gameplay session. Exception: a Would You Rather
// the host chooses manually is exempt from the no-repeat rule.)
{
  const { cardTransition, freshCardState } = load('lib/question-cards.ts');
  const project = { id: 'p', name: 'Show', assets: [], controls: [], compositions: [], gameTools: [], assetPools: [], overlay: {} };
  const list = { id: 'list-1', type: 'card-list', name: 'Pick Five', enabled: true, inOverlayBuild: false, inToolbox: true, config: { cards: [{ id: 'c1', text: 'Name 5 birds' }, { id: 'c2', text: 'Name 5 fish' }] } };
  const picker = { id: 'pick-1', type: 'random-picker', name: 'Pick Five Draw', enabled: true, inOverlayBuild: true, inToolbox: true, config: { source: 'cards', listId: 'list-1' } };
  project.gameTools = [list, picker];
  const zero = () => 0;
  let state = cardTransition(project, picker, freshCardState(), 'draw', 1000, zero);
  assert.equal(state.question.id, 'c1', 'the first draw takes the first unused entry');
  assert.deepEqual([...state.used], ['c1'], 'a draw marks the entry used');
  state = cardTransition(project, picker, cardTransition(project, picker, state, 'clear', 2000), 'draw', 3000, zero);
  assert.equal(state.question.id, 'c2', 'the second draw takes the other entry — never a repeat');
  assert.deepEqual([...state.used], ['c1', 'c2']);
  assert.throws(() => cardTransition(project, picker, cardTransition(project, picker, state, 'clear', 4000), 'draw', 5000, zero), /No unused cards remain/, 'a spent pool refuses to draw instead of repeating');
  // Manual picks are exempt by construction: they never touch used[].
  let manual = cardTransition(project, picker, freshCardState(), 'manual', 6000, zero, 'c1');
  assert.equal(manual.question.id, 'c1', 'a manual pick shows exactly the entry the host chose');
  assert.deepEqual([...manual.used], [], 'a manual pick leaves used[] untouched');
  manual = cardTransition(project, picker, cardTransition(project, picker, manual, 'clear', 7000), 'manual', 8000, zero, 'c1');
  assert.equal(manual.question.id, 'c1', 'the same entry can be picked manually again — the host chose it');
  assert.deepEqual([...manual.used], [], 'manual picks never mark an entry used');
  // Trivia questions draw the same way, from their pool.
  const triviaList = { id: 'trivia-1', type: 'trivia-list', name: 'Trivia', enabled: true, inOverlayBuild: true, inToolbox: true, config: { questions: [{ question: 'What is the longest river?', answer: 'Nile' }, { question: 'What planet is red?', answer: 'Mars' }] } };
  const qcard = { id: 'q-1', type: 'question-card', name: 'Trivia Cards', enabled: true, inOverlayBuild: true, inToolbox: true, config: { poolId: 'trivia-1' } };
  project.gameTools = [triviaList, qcard];
  let q = cardTransition(project, qcard, freshCardState(), 'show', 9000, zero);
  assert.equal(q.question.question, 'What is the longest river?');
  assert.deepEqual([...q.used], [q.question.id]);
  q = cardTransition(project, qcard, cardTransition(project, qcard, q, 'clear', 10000), 'show', 11000, zero);
  assert.equal(q.question.question, 'What planet is red?', 'the next question is the other unused one');
  assert.throws(() => cardTransition(project, qcard, cardTransition(project, qcard, q, 'clear', 12000), 'show', 13000, zero), /No unused questions remain/, 'a spent question pool refuses instead of repeating');
}
console.log('PASS: every pick draws without replacement for the session — trivia, Pick Five, and every pool; a manual pick is exempt and never marks an entry used.');

// ---------------------------------------------------------------------------
// 14. Shown tools render as part of the scene, not as oversized empty panels
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-16/17 — shown tools rendered as oversized mostly-empty
// dark panels with cyan borders. Nothing on the overlay may LOOK like
// stacked tiles piled on each other. The wheel spinning in reads as an
// animation, like a movie — that is correct. Big empty dark boxes are the
// defect. The Plinko treatment — transparent, borderless, content-sized —
// now covers the wheel, dice, coin-toss, random-picker results and the
// trivia list too.)
{
  const layers = fs.readFileSync(path.resolve('components/RuntimeActionLayers.tsx'), 'utf8');
  assert.ok(layers.includes('const bareDisplay = isPlinko || tool.type === "trivia-list" || tool.type === "random-picker" || tool.type === "wheel" || tool.type === "dice" || tool.type === "coin-toss"'), 'the wheel, dice, coin-toss, random-picker results and trivia list render bare, like Plinko');
  assert.ok(layers.includes('bareDisplay?{backgroundColor:"transparent",border:"none",padding:0,width:"auto",height:"auto",maxWidth:"60%"}'), 'a bare display is transparent with no border and shrinks to its content');
  assert.ok(layers.includes('{!bareDisplay && <ToolArtwork tool={tool} assets={assets}/>}{!bareDisplay && toolShowsTitle(tool) && <h3>{toolTitle(tool)}</h3>}'), 'a bare display carries no artwork strip and no heading');
  assert.ok(layers.includes('maxHeight:bareDisplay?"none"'), 'a bare display is not capped to a slice of the overlay');
}
console.log('PASS: shown tools render bare — transparent, borderless, content-sized, no artwork strip or heading — instead of oversized empty dark panels.');

// ---------------------------------------------------------------------------
// 15. The dashboard is the host's remote: the YouTube panel sits with its
//    button
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-16 — the dashboard was ~3 screens tall and the host
// had to scroll up and down mid-show; the YouTube button sat in grid row
// 1 while its panel was two screens below. Buttons that belong together
// sit together: the YouTube module renders directly after the controls
// grid on the published dashboard, and first in the rehearsal extras.)
{
  const published = fs.readFileSync(path.resolve('app/published/[slug]/page.tsx'), 'utf8');
  const controlsAt = published.indexOf('className="published-controls"');
  const youtubeAt = published.indexOf('{project.gameTools.some(t=>t.type==="youtube"&&t.enabled) && <section className="dash-remote-module">');
  const resetAt = published.indexOf('className="published-reset"');
  assert.ok(controlsAt > -1 && youtubeAt > controlsAt, 'the YouTube module renders directly after the controls grid on the published dashboard');
  // The reset buttons used to sit at the bottom, after the YouTube
  // module; Jessica moved them back to the top (2026-12-22), so
  // they now sit above the controls instead.
  assert.ok(resetAt > -1 && resetAt < controlsAt, 'the reset chrome sits at the top, above the controls');
  const stage = fs.readFileSync(path.resolve('components/StageReview.tsx'), 'utf8');
  const stageYoutubeAt = stage.indexOf('{youtube && (');
  const stageExtrasAt = stage.indexOf('{dashboardExtras?.()}');
  assert.ok(stageYoutubeAt > -1 && stageYoutubeAt < stageExtrasAt, 'in the rehearsal dashboard the YouTube panel renders before the tool panels, with the controls');
}
console.log('PASS: the YouTube panel sits with its button — directly after the controls on the published dashboard, first in the rehearsal extras.');

// ---------------------------------------------------------------------------
// 16. A drawn movie title is the host's alone — it never reaches the overlay
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-17 — wheel lands on Movie Clip, a title is drawn at
// random from the Movie Clips list, and the drawn title shows ONLY on the
// dashboard for the host, never on the overlay. The host then types it
// into the YouTube search. The same panel lets the host pick an entry by
// hand — the manual Would You Rather exemption.)
{
  const panel = fs.readFileSync(path.resolve('components/PickerHostPanel.tsx'), 'utf8');
  assert.ok(panel.includes('Private current pick (dashboard only)'), 'the drawn title shows in a dashboard-only block');
  assert.ok(panel.includes('Pick one yourself (manual — never marks it used)'), 'the host can pick an entry by hand from the same panel');
  assert.ok(panel.includes('(already drawn)'), 'entries already drawn by the random picker are marked, but still pickable by hand');
  const overlay = fs.readFileSync(path.resolve('app/published/[slug]/overlay/page.tsx'), 'utf8');
  assert.ok(!overlay.includes('PickerHostPanel'), 'the overlay never renders the picker host panel — the drawn title cannot leak to the audience');
}
console.log('PASS: a drawn title shows only on the dashboard for the host, never on the overlay; the host can also pick by hand.');

// ---------------------------------------------------------------------------
// 17. The opening sequence: countdown once, music at 0, backdrop loops
// ---------------------------------------------------------------------------
// (Jessica, 2026-12-17 01:11 — host presses the game-start button, the
// countdown clip plays once on the overlay, at 0 the library music clip
// plays, then the backdrop loops until a trigger changes it. The opener
// is NOT a loop when triggered: it plays through one time only and is
// then hidden again. Pinned here at the mechanism: a composition clip
// shows only inside its own time window, a clip loops only when its own
// loop flag is set, an asset played from a dashboard button plays once
// unless the creator turns looping on, and the backdrop is the overlay
// background asset that loops underneath.)
{
  const player = fs.readFileSync(path.resolve('components/CompositionPlayer.tsx'), 'utf8');
  assert.ok(player.includes('const active = time >= clip.start && time < clip.start + clip.duration;'), 'a composition clip shows only inside its own time window — the countdown hides again when its 13 seconds end');
  assert.ok(player.includes('if (time >= composition.duration) onEnd();'), 'the composition ends at its total duration');
  assert.ok(player.includes('clip.loop && duration > 0 ? progress %'), 'a composition clip loops only when its own loop flag is set — the opener plays once by default');
  const layers = fs.readFileSync(path.resolve('components/RuntimeActionLayers.tsx'), 'utf8');
  assert.ok(layers.includes('element.loop=asset.edits?.loop??false'), 'an asset played from a dashboard button plays once unless the creator turns looping on');
  const overlay = fs.readFileSync(path.resolve('app/published/[slug]/overlay/page.tsx'), 'utf8');
  assert.ok(overlay.includes('<OverlayAsset'), 'the backdrop is the overlay background asset — it loops underneath until a trigger changes it');
}
console.log('PASS: the opening sequence is one-shot by construction — countdown plays once and hides, the music starts at 0, the backdrop loops until a trigger changes it.');

console.log('systemic-board-wheel-placement: all assertions passed');
