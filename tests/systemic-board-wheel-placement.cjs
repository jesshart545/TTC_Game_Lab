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
  // video she showed): bright wedges, big dark numbers, a green centre —
  // not the old teal/purple pair with tiny white text.
  assert.ok(html.includes('#e63946') && html.includes('#2a9d5c') && html.includes('#ffd166'), 'the wedges use the bright real-show palette');
  assert.ok(!html.includes('#154c69') && !html.includes('#512b75'), 'the old teal/purple pair is gone from the wheel');
  assert.ok(html.includes('font-size="9"'), 'twenty wedges still get a readable label size, not the old size 5');
  assert.ok(html.includes('fill="#14213a"'), 'the wedge labels are dark on the bright wedges, like the real wheel');
  assert.ok(html.includes('#1e7a3c'), 'the centre hub is green, like the real wheel');
  // The shared wheel display itself is a wheel on every surface.
  const hostSource = fs.readFileSync('components/WheelHostPanel.tsx', 'utf8');
  assert.ok(hostSource.includes('WheelDisplay'), 'the host panel uses the shared wheel display');
  const editorSource = fs.readFileSync('components/GameToolEditor.tsx', 'utf8');
  assert.ok(editorSource.includes('WheelDisplay'), 'the workshop editor still previews the wheel');
}
console.log('PASS: the dashboard wheel is a round wheel graphic with its wedges; slot editing still works.');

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
  for (const type of ['blank-board', 'wheel', 'dice', 'coin-toss', 'poll', 'trivia-list']) {
    assert.ok(overlay.includes(`activeTool.type==="${type}"`), `the published overlay map names ${type}`);
  }
  assert.ok(overlay.includes('if(activeTool.type==="blank-board"||activeTool.type==="wheel"||activeTool.type==="dice"||activeTool.type==="coin-toss"||activeTool.type==="poll"||activeTool.type==="trivia-list")return null'), 'the published overlay map returns null for fire-only tools instead of rendering them as static panels');
  // The scoreboard is owned by QuestionCards, never by the static map.
  assert.ok(overlay.includes('if(activeTool.type==="scoreboard")return null'), 'the published overlay map returns null for the scoreboard — QuestionCards owns its one copy');
  // The background is the exception and is untouched: the page still
  // renders its background asset on the overlay.
  assert.ok(overlay.includes('<OverlayAsset'), 'the published overlay still renders its background asset');
  assert.ok(overlay.includes('backgroundAsset'), 'the published overlay still has its background');
}
console.log('PASS: the published overlay shows only what the host fires — except the background.');

console.log('systemic-board-wheel-placement: all assertions passed');
