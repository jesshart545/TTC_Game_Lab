const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');

// Minimal TS/TSX module loader (tests/load.cjs pattern, plus JSX + CSS stubs).
const cache={};
function loadModule(file){
  const abs=path.resolve(__dirname,'..',file);
  if(cache[abs])return cache[abs];
  const exports={};cache[abs]=exports;
  const code=ts.transpileModule(fs.readFileSync(abs,'utf8'),{compilerOptions:{jsx:abs.endsWith('.tsx')?ts.JsxEmit.ReactJSX:undefined,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},fileName:abs}).outputText;
  const localRequire=(id)=>{
    if(id.endsWith('.css'))return {};
    if(id.startsWith('.')){
      const base=path.join(path.dirname(abs),id);
      for(const cand of [base+'.tsx',base+'.ts',base]){if(fs.existsSync(cand)&&fs.statSync(cand).isFile())return loadModule(path.relative(path.resolve(__dirname,'..'),cand));}
      throw new Error('cannot resolve '+id+' from '+file);
    }
    return require(id);
  };
  vm.runInNewContext(code,{exports,require:localRequire,crypto:require('node:crypto').webcrypto,Uint32Array,Date,Math,Set,Map,AbortController,AbortSignal,setTimeout,clearTimeout,console});
  return exports;
}
const read=(f)=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const project=(gameTools)=>({id:'proj',name:'Show',assets:[],controls:[],compositions:[],gameTools,assetPools:[],overlay:{}});
const tool=(type,config)=>({id:'tool-'+type,type,name:type,enabled:true,inOverlayBuild:true,inToolbox:true,config});

/* ---------- (a) Standing renders are wired into every surface ---------- */
const overlay=read('app/published/[slug]/overlay/page.tsx');
assert(overlay.includes('StandingToolFace'),'published overlay renders standing faces for the chance games and the picker');
assert(overlay.includes('if(activeTool.type==="countdown")return null'),'published overlay never stands a countdown as a static panel — the countdown is fire-only, its fired run is its single owner (Yippee Ki Yay fix pass, 2026-12-17)');
assert(overlay.includes('RuntimeActionLayers'),'published overlay renders the live run layer that owns the fired countdown');
assert(overlay.includes('GameInfoOverlay')&&overlay.includes('freshCardState()'),'published overlay stands the gift guide with a fresh state when no live state shows it');
assert(overlay.includes('cardPhase'),'published overlay coordinates the gift guide with the QuestionCards path so it renders exactly once');
assert(overlay.includes('if(shown||activeTool.config?.triggerOnly)return null'),'published overlay leaves no empty artwork frame standing when the gift guide is shown by its live state or is trigger-only');
const projectPage=read('app/project/[id]/page.tsx');
assert.equal((projectPage.match(/<StandingTools/g)||[]).length,1,'the draft overlay mounts the shared standing layer — the duplicated preview-panel copy is gone with the Create-step preview (Jessica, 2026-12-12/13)');
assert(read('components/BuildSpace.tsx').includes('standsOnOverlay(tool)'),'BuildSpace does not stack an appearance preview over a tool that already stands');
assert(read('components/StageReview.tsx').includes('standsOnOverlay(tool)'),'StageReview does not stack an appearance preview over a tool that already stands');
const editorSrc=read('components/GameToolEditor.tsx');
assert(editorSrc.includes('Keep this game on the overlay the whole show'),'the chance-game editor offers the plain whole-show toggle');
assert(editorSrc.includes('cfg.alwaysVisible===true')&&editorSrc.includes('update({alwaysVisible:e.target.checked})'),'the editor toggle reads and writes the alwaysVisible opt-in, off by default');
for(const route of ['app/api/jewel/route.ts','app/api/ai/route.ts']){
  const src=read(route);
  assert(src.includes('alwaysVisible'),'both assistant prompts document the alwaysVisible opt-in for the chance games');
  assert(!src.includes('stand on the overlay as placed games'),'the old standing-by-default assistant guidance is gone');
}
console.log('PASS: standing renders wired into the published overlay, the one draft preview copy, BuildSpace and StageReview through one shared helper.');

/* ---------- Standing faces show the real game, never a fake result ---------- */
const standingModule=loadModule('components/StandingToolFace.tsx');
const {StandingToolFace,standsOnOverlay}=standingModule;const StandingTools=standingModule.default;
const face=(t,p)=>renderToStaticMarkup(React.createElement(StandingToolFace,{tool:t,project:p||project([])}));

let html=face(tool('plinko',{slots:['10','Jackpot','50'],rows:9}));
assert(html.includes('Jackpot')&&html.includes('Ready to drop'),'plinko stands as its real board with its saved slots');
assert(!html.includes('Landed on'),'plinko standing face presents no landed result');

html=face(tool('higher-lower',{cards:[{label:'7',value:7},{label:'K',value:13}]}));
assert(html.includes('>7<')&&html.includes('Draw a card to begin'),'higher-lower stands with its deck face up');
assert(!html.includes('CORRECT')&&!html.includes('WRONG'),'higher-lower standing face presents no guessed outcome');

html=face(tool('cliffhanger',{items:[{label:'Toaster',price:30}],stepsToFall:10,dollarsPerStep:2}));
assert(html.includes('Toaster'),'cliffhanger stands with its first saved item showing');
assert(!html.includes('$'),'cliffhanger standing face renders no dollar sign');

html=face(tool('random-picker',{source:'cards',items:['Alpha','Beta','Gamma']}));
assert(html.includes('Alpha · Beta · Gamma'),'random picker stands with its whole pool listed');
assert(!html.includes('role="status"'),'random picker standing face presents no item as the pick');

const deck=project([tool('card-list',{cards:[{id:'c1',text:'One'},{id:'c2',text:'Two'},{id:'c3',text:'Three'}]})]);
deck.gameTools[0].id='list-1';deck.gameTools[0].enabled=true;
html=face(tool('random-picker',{source:'cards',listId:'list-1'}),deck);
assert(html.includes('One · Two · Three'),'random picker stands with the items of the card list it draws from');

// A dashboard-only picker never stands (Jessica, 2026-12-20): the
// three clip lists (Movies, TV Theme Songs, Name That Artist) are
// host-only — the whole pool must never be visible to the audience,
// ever. The draw privacy keeps a drawn title off the overlay, but
// the standing layer rendered the picker's whole pool on the
// overlay from page load. A normal picker still stands with its
// whole pool listed, as above.
assert(!standsOnOverlay(tool('random-picker',{source:'cards',listId:'list-1',dashboardOnly:true})),'a dashboard-only random-picker does NOT stand on the overlay');
assert(standsOnOverlay(tool('random-picker',{source:'cards',items:['Alpha','Beta','Gamma']})),'a normal random-picker still stands');
const dashboardOnlyProject=project([tool('card-list',{cards:[{id:'c1',text:'One'},{id:'c2',text:'Two'},{id:'c3',text:'Three'}]}),tool('random-picker',{source:'cards',listId:'list-1',dashboardOnly:true})]);
dashboardOnlyProject.gameTools[0].id='list-1';dashboardOnlyProject.gameTools[1].id='picker-1';
const dashboardOnlyLayer=renderToStaticMarkup(React.createElement(StandingTools,{project:dashboardOnlyProject,states:{}}));
assert(!dashboardOnlyLayer.includes('One')&&!dashboardOnlyLayer.includes('Two')&&!dashboardOnlyLayer.includes('Three')&&!dashboardOnlyLayer.includes('runtime-tool-random-picker'),'a dashboard-only picker contributes no markup to the standing layer — its whole pool stays off the overlay');

// An image-source picker never stands (Jessica, 2026-12-20): the
// "W U Rather Draw" pill — an image-source picker has no text pool,
// so its standing face is only its bare title label sitting on the
// overlay from page load, with no audience purpose. The drawn image
// itself is rendered by QuestionCards when the host draws, unchanged.
// A normal text/card picker still stands with its whole pool listed,
// as above.
assert(!standsOnOverlay(tool('random-picker',{source:'images',title:'W U Rather Draw'})),'an image-source random-picker does NOT stand on the overlay');
assert(overlay.includes('activeTool.config?.source==="images"'),'published overlay returns null for an image-source random-picker before the standing branch');
const imagePickerProject=project([tool('random-picker',{source:'images',title:'W U Rather Draw'})]);
imagePickerProject.gameTools[0].id='picker-1';
const imagePickerLayer=renderToStaticMarkup(React.createElement(StandingTools,{project:imagePickerProject,states:{}}));
assert(!imagePickerLayer.includes('W U Rather Draw')&&!imagePickerLayer.includes('runtime-tool-random-picker'),'an image-source picker contributes no markup to the standing layer — its bare title never stands on the overlay');

// A triggerOnly picker never stands (Jessica, 2026-12-21): the
// "Pick Five Challenge Draw" box — a triggerOnly picker appears
// only when fired, the blank-board/trivia precedent, so its
// standing face listing the ENTIRE pool in yellow text sat on the
// overlay from page load, and the whole list was never separated
// into individual cards the draw could place one at a time. The
// drawn card still renders through QuestionCards when the host
// fires the button, unchanged — only the standing face goes. A
// normal picker still stands with its whole pool listed, as above.
assert(!standsOnOverlay(tool('random-picker',{source:'cards',listId:'list-1',triggerOnly:true})),'a trigger-only random-picker does NOT stand on the overlay');
assert(standsOnOverlay(tool('random-picker',{source:'cards',items:['Alpha','Beta','Gamma']})),'a normal random-picker still stands');
const triggerOnlyProject=project([tool('card-list',{cards:[{id:'c1',text:'One'},{id:'c2',text:'Two'},{id:'c3',text:'Three'}]}),tool('random-picker',{source:'cards',listId:'list-1',triggerOnly:true})]);
triggerOnlyProject.gameTools[0].id='list-1';triggerOnlyProject.gameTools[1].id='picker-1';
const triggerOnlyLayer=renderToStaticMarkup(React.createElement(StandingTools,{project:triggerOnlyProject,states:{}}));
assert(!triggerOnlyLayer.includes('One')&&!triggerOnlyLayer.includes('Two')&&!triggerOnlyLayer.includes('Three')&&!triggerOnlyLayer.includes('runtime-tool-random-picker'),'a trigger-only picker contributes no markup to the standing layer — its whole pool stays off the overlay');
assert(overlay.includes('activeTool.type==="random-picker"&&(activeTool.config?.dashboardOnly===true||activeTool.config?.source==="images"||activeTool.config?.triggerOnly===true)'),'published overlay returns null for a trigger-only random-picker before the standing branch');
// The Set the Stage mirror agrees: a trigger-only picker gets no
// placement slot and no drag frame, so nothing in the staging area
// treats it as a standing piece of the overlay either.
const {standsPlaced,assignStandingPlacements:assignSlots}=loadModule('lib/standing-placement.ts');
assert(!standsPlaced(tool('random-picker',{source:'cards',listId:'list-1',triggerOnly:true})),'a trigger-only random-picker is not a standing placement');
assert(standsPlaced(tool('random-picker',{source:'cards',listId:'list-1'})),'a normal random-picker is still a standing placement');
const triggerOnlySlotted=assignSlots(triggerOnlyProject);
assert(!triggerOnlySlotted.gameTools[1].config.placement,'the slot pass gives a trigger-only picker no placement');

// The standing display reads the same config the editors write: change
// the config and the standing face changes with it.
const before=face(tool('plinko',{slots:['Red','Blue'],rows:9}));
const after=face(tool('plinko',{slots:['Green','Gold'],rows:9}));
assert(before.includes('Red')&&after.includes('Gold')&&!after.includes('Red'),'standing face follows the saved config (editor/Jewel edits flow into it)');

assert(!standsOnOverlay(tool('plinko',{})),'a placed plinko does NOT stand by default — it is a show tool the host brings up from the dashboard');
assert(standsOnOverlay(tool('plinko',{alwaysVisible:true})),'a plinko the creator chose to keep on the overlay the whole show stands');
assert(!standsOnOverlay(tool('plinko',{triggerOnly:true})),'a trigger-only plinko without the opt-in appears only when fired');
assert(!standsOnOverlay({...tool('plinko',{alwaysVisible:true}),inOverlayBuild:false}),'an unplaced plinko does not stand even with the opt-in');
console.log('PASS: standing faces show the real configured games — board, deck, items, values, pool — with no fake result standing.');

/* ---------- Gift guide stands exactly once; a countdown never stands ----------
   Yippee Ki Yay fix pass (Jessica, 2026-12-17): a countdown was standing
   as a frozen StyledTimer at its full total beside the live fired copy —
   the visible copy froze while the hidden duplicate counted. One timer
   per feature, visible on the overlay, counting down the set time: the
   fired run is the timer's single owner, and the standing layer
   contributes no countdown markup at all. */
const guide=tool('game-tool-list',{entries:[{id:'e1',name:'Rose',meaning:'Skip a question'}]});
let layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([guide]),states:{}}));
assert(layer.includes('Rose')&&layer.includes('Skip a question'),'gift guide stands from page load with its configured entries');
const shownState={version:1,gameId:'g',used:[],question:null,shownAt:0,revealAt:null,cleared:false,blankText:'Gift Guide'};
layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([guide]),states:{[guide.id]:shownState}}));
assert(!layer.includes('Rose'),'when a live state shows the gift guide through QuestionCards, the standing layer does not render it twice');
layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([tool('countdown',{seconds:30})]),states:{}}));
assert(!layer.includes('styled-timer')&&!layer.includes('>30<'),'a countdown contributes no markup to the standing layer — it appears only when a timer control fires it');
assert(!standsOnOverlay(tool('countdown',{seconds:30})),'a countdown never stands, even placed');
console.log('PASS: gift guide stands exactly once (standing when idle, live state when shown); a countdown never stands — it is fire-only.');

/* ---------- (b) No dollar signs in what this build touches ---------- */
assert(!overlay.includes('$${q.value}')&&!overlay.includes('$${triviaQuestion.value}')&&!overlay.includes('runtime-trivia-value">$'),'overlay trivia clue values render as plain numbers');
const {CliffhangerDisplay}=loadModule('components/ChanceTools.tsx');
html=renderToStaticMarkup(React.createElement(CliffhangerDisplay,{outcome:{phase:'guess',item:{label:'Lamp',price:50},guess:40,price:50,diff:10,steps:10,position:10,stepsToFall:25},elapsed:2000}));
assert(html.includes('Guessed')&&html.includes('40')&&!html.includes('$'),'cliffhanger guess line renders plain numbers with no dollar sign');
console.log('PASS: no dollar sign renders in the overlay trivia values or the cliffhanger guess line.');

/* ---------- (c) Jewel build-edits can create and edit the key config ---------- */
const {applyBuildChanges}=loadModule('lib/build-edits.ts');
const {gameEntries}=loadModule('lib/game-tools.ts');
const create=(type,config)=>{const r=applyBuildChanges(project([]),{newTools:[{type,name:type,config}]});const t=r.project.gameTools.find(x=>x.type===type);assert(t,`Jewel can create a ${type}`);return t;};
assert.deepEqual(create('plinko',{slots:['A','B'],rows:12}).config.slots,['A','B']);
assert.equal(create('plinko',{slots:['A'],rows:12}).config.rows,12);
assert.deepEqual(create('higher-lower',{cards:[{label:'3',value:3}]}).config.cards,[{label:'3',value:3}]);
const cliff=create('cliffhanger',{items:[{label:'Lamp',price:20}],stepsToFall:15,dollarsPerStep:2});
assert.deepEqual(cliff.config.items,[{label:'Lamp',price:20}]);assert.equal(cliff.config.stepsToFall,15);assert.equal(cliff.config.dollarsPerStep,2);
const picker=create('random-picker',{source:'cards',listId:'list-9'});
assert.equal(picker.config.source,'cards');assert.equal(picker.config.listId,'list-9');
assert.equal(create('countdown',{seconds:45}).config.seconds,45);
const guideTool=create('game-tool-list',{entries:[{name:'Rose',meaning:'Skip a question'},{id:'kept-id',name:'Star',meaning:'Shine'}]});
assert.equal(gameEntries(guideTool).length,2,'Jewel-built gift guide entries survive (ids assigned when the model omits them)');
assert.equal(gameEntries(guideTool)[1].id,'kept-id','provided entry ids are preserved');

const existing=project([tool('plinko',{slots:['Old'],rows:9}),tool('game-tool-list',{entries:[]})]);
const edited=applyBuildChanges(existing,{gameTools:[{id:'tool-plinko',config:{slots:['X','Y','Z']}},{id:'tool-game-tool-list',config:{entries:[{name:'Gem',meaning:'Extra life'}]}}]});
assert.deepEqual(edited.project.gameTools.find(t=>t.type==='plinko').config.slots,['X','Y','Z'],'Jewel can edit plinko slots on an existing tool');
assert.equal(gameEntries(edited.project.gameTools.find(t=>t.type==='game-tool-list')).length,1,'Jewel can edit gift guide entries on an existing tool (ids assigned)');
for(const route of ['app/api/jewel/route.ts','app/api/ai/route.ts']){
  const src=read(route);
  assert(src.includes('"plinko"|"higher-lower"|"cliffhanger"|"blank-board"'),route+' documents the three chance games as creatable tool types');
  assert(src.includes('stepsToFall and dollarsPerStep'),route+' documents the chance-game config keys');
}
console.log('PASS: Jewel build-edits create and edit plinko slots/rows, higher-lower cards, cliffhanger items/prices/steps, gift guide entries, picker source/list and countdown seconds; both assistant prompts document them.');

/* ---------- (d) A connected chance game is fire-only by default ----------
   The visibility model (Jessica, corrected 2026-11-14): the chance
   games are features of the whole gameshow live — they are NOT
   visible on the overlay the whole time unless the creator wants
   them to be; that is why they are game show tools. Wiring a chance
   game's play button must leave it fire-only: no forced standing
   (no alwaysVisible added) and no forced triggerOnly either (that
   flag also governs how long a fired run stays up). Standing is the
   creator's per-tool opt-in — config.alwaysVisible === true — set
   in the tool's editor or by Jewel when the creator asks for it. */
const connected=(type,config)=>applyBuildChanges(project([]),{newTools:[{type,name:type,config,connect:true}]});
for(const [type,config] of [['plinko',{slots:['10','50','100'],rows:8}],['higher-lower',{cards:[{label:'7',value:7},{label:'K',value:13}]}],['cliffhanger',{items:[{label:'Lamp',price:20}],stepsToFall:15}]]){
  const r=connected(type,config),t=r.project.gameTools.find(x=>x.type===type);
  assert(t,`Jewel can create a connected ${type}`);
  assert.equal(t.inOverlayBuild,true,`a connected ${type} is placed on the overlay build`);
  assert(!t.config.triggerOnly,`a connected ${type} is NOT made trigger-only by its play button`);
  assert(!t.config.alwaysVisible,`creation carries no standing opt-in for a connected ${type} by default`);
  assert(!standsOnOverlay(t),`a connected ${type} is fire-only by default — it does not stand`);
  assert(r.project.controls.some(c=>(c.toolIds||[]).includes(t.id)),`a connected ${type} still gets its dashboard button`);
}
// With the creator's opt-in, the standing layer renders the placed
// board from config alone — no run state, no dashboard action first.
layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([tool('plinko',{slots:['10','50','100'],rows:8,alwaysVisible:true})]),states:{}}));
assert(layer.includes('chance-plinko')&&layer.includes('50')&&layer.includes('Ready to drop'),'the standing layer renders the opted-in plinko board (pegs and slots) from its saved config alone');
// Without the opt-in, the same tool contributes NO markup to the
// standing layer at all — no empty frame standing in its place.
layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([tool('plinko',{slots:['10','50','100'],rows:8})]),states:{}}));
assert(!layer.includes('chance-plinko')&&!layer.includes('runtime-tool-plinko'),'a fire-only plinko contributes no markup to the standing layer — no empty frame');
// An opt-in stated in the creation config survives the connect, and
// the game then stands; an explicit triggerOnly also survives, and
// without the opt-in it stays fire-only.
const pinned=connected('plinko',{slots:['10','50'],rows:8,alwaysVisible:true}).project.gameTools.find(x=>x.type==='plinko');
assert.equal(pinned.config.alwaysVisible,true,'an explicit alwaysVisible in the creation config is preserved when the play button is wired');
assert(standsOnOverlay(pinned),'a chance game created with the opt-in stands');
const hidden=connected('plinko',{slots:['10','50'],rows:8,triggerOnly:true}).project.gameTools.find(x=>x.type==='plinko');
assert.equal(hidden.config.triggerOnly,true,'an explicit triggerOnly in the creation config is preserved when the play button is wired');
assert(!standsOnOverlay(hidden),'an explicitly button-only plinko does not stand');
layer=renderToStaticMarkup(React.createElement(StandingTools,{project:project([hidden]),states:{}}));
assert(!layer.includes('chance-plinko')&&!layer.includes('runtime-tool-plinko'),'a trigger-only plinko contributes no markup to the standing layer — no empty frame');
// And on the published overlay the persistent map returns nothing at
// all for a chance game without the opt-in (the fired run layer
// presents it when the host fires it; nothing stands in its place).
assert(overlay.includes('if(activeTool.config?.alwaysVisible!==true&&(activeTool.type==="plinko"||activeTool.type==="higher-lower"||activeTool.type==="cliffhanger"))return null'),'published overlay renders nothing — no empty frame — for a chance game the creator did not keep visible');
assert(overlay.includes('activeTool.config?.alwaysVisible===true && (activeTool.type==="plinko"'),'published overlay renders the standing face only for an opted-in chance game');
console.log('PASS: wiring a chance game\'s play button leaves it fire-only (no opt-in, no forced triggerOnly) with its button intact; an explicit opt-in stands and renders, and renders no frame anywhere without it.');

/* ---------- (e) Placed standing games get real, separate placements ----------
   Regression for the 2026-11-14 live recheck: Jewel placed several
   standing chance games in "Standing Games Recheck" and they all
   rendered stacked at the same central
   position. Their creation defaults carry no placement, no creation
   path assigned one, overlayToolPlacement returned {} and the
   .runtime-game-tool CSS class centered every one of them. Jewel's
   move edits then failed outright or landed on the wrong copy of
   the placement. The pins below cover the whole chain. */
const {assignStandingPlacements,standingSlots}=loadModule('lib/standing-placement.ts');
const {overlayToolPlacement}=loadModule('lib/tool-style.ts');
const {validateExplicitSettings}=loadModule('lib/ai-edit-validation.ts');
const rectOverlap=(a,b)=>{const w=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x);const h=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);return w>0&&h>0?w*h:0;};

// Creation through the Jewel path, one edit per game (the recheck's
// shape): every placed game leaves with a placement, and no two
// placements substantially overlap.
let built=project([]);
for(const [type,config] of [['plinko',{slots:['10','50','100'],rows:8,alwaysVisible:true}],['higher-lower',{cards:[{label:'7',value:7}],alwaysVisible:true}],['cliffhanger',{items:[{label:'Lamp',price:20}],alwaysVisible:true}]]){
  built=applyBuildChanges(built,{newTools:[{type,name:type,config,connect:true}]}).project;
}
const placedTools=built.gameTools.filter(t=>standingSlots&&t.config.placement);
assert.equal(placedTools.length,3,'every opted-in chance game leaves creation with a placement');
assert.deepEqual(built.gameTools.find(t=>t.type==='plinko').config.placement,standingSlots[0],'the first standing game takes the center slot');
for(let i=0;i<placedTools.length;i++)for(let j=i+1;j<placedTools.length;j++){
  const a=placedTools[i].config.placement,b=placedTools[j].config.placement;
  assert(rectOverlap(a,b)<=0.2*Math.min(a.width*a.height,b.width*b.height),`placements of ${placedTools[i].type} and ${placedTools[j].type} do not stack`);
}
// The same four in ONE creation edit slot in order too.
const batch=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{alwaysVisible:true},connect:true},{type:'higher-lower',name:'H',config:{alwaysVisible:true},connect:true},{type:'cliffhanger',name:'C',config:{alwaysVisible:true},connect:true}]}).project;
assert.equal(JSON.stringify(batch.gameTools.map(t=>t.config.placement)),JSON.stringify(standingSlots.slice(0,3)),'three opted-in games created in one edit take center + two quadrants in order');
// Fire-only chance games (no opt-in) get NO placement completion —
// they are not standing pieces of the overlay, so there is nothing
// to spread out and nothing to drag in Set the Stage.
const fireOnly=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{},connect:true},{type:'higher-lower',name:'W',config:{},connect:true}]}).project;
assert(fireOnly.gameTools.every(t=>!t.config.placement),'fire-only chance games leave creation with no placement');
const fireOnlyPass=assignStandingPlacements(project([tool('plinko',{}),tool('higher-lower',{})]));
assert(fireOnlyPass.gameTools.every(t=>!t.config.placement),'the slot pass skips fire-only chance games entirely');
const mixedPass=assignStandingPlacements(project([tool('plinko',{}),tool('higher-lower',{alwaysVisible:true})]));
assert(!mixedPass.gameTools[0].config.placement&&mixedPass.gameTools[1].config.placement,'in a mixed set only the opted-in game is slotted');
// A lone standing game is unchanged in spirit: the center slot.
const lone=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{alwaysVisible:true},connect:true}]}).project.gameTools[0];
assert.deepEqual(lone.config.placement,standingSlots[0],'a single standing game takes the center slot');
// An unplaced (not connected) tool is not slotted — it does not stand.
const shelved=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{}}]}).project.gameTools[0];
assert(!shelved.config.placement,'a tool that is not placed on the overlay build gets no slot');
// A placement stated at creation is respected, never overwritten.
const stated=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{placement:{x:60,y:60,width:30,height:30}},connect:true}]}).project.gameTools[0];
assert.equal(JSON.stringify(stated.config.placement),JSON.stringify({x:60,y:60,width:30,height:30}),'a placement stated at creation is kept exactly');
// A partial statement is completed from a slot, not replaced.
const partial=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'P',config:{alwaysVisible:true,placement:{x:0,y:0}},connect:true}]}).project.gameTools[0];
assert.equal(partial.config.placement.x,0);assert.equal(partial.config.placement.y,0);
assert.equal(typeof partial.config.placement.width,'number','a partial placement is completed with a slot size');
// Existing saved placements are never moved by a later edit.
const kept=applyBuildChanges(batch,{gameTools:[{id:batch.gameTools[0].id,config:{slots:['1','2']}}]}).project;
assert.equal(JSON.stringify(kept.gameTools.map(t=>t.config.placement)),JSON.stringify(standingSlots.slice(0,3)),'an unrelated later edit never re-slots placed games');
// The slot pass itself: deterministic, and a no-op (same object) when
// nothing needs a placement.
assert.equal(assignStandingPlacements(batch),batch,'assignStandingPlacements returns the project untouched when every standing game is placed');
const healed=assignStandingPlacements(project([tool('plinko',{alwaysVisible:true}),tool('higher-lower',{alwaysVisible:true})]));
assert.equal(JSON.stringify(healed.gameTools.map(t=>t.config.placement)),JSON.stringify(standingSlots.slice(0,2)),'the slot pass heals saved unplaced opted-in games in saved order');
console.log('PASS: placed standing games leave every creation path with the next free slot — center, then quadrants — stated placements respected, existing ones never moved.');

/* ---------- (f) Jewel move edits land on the placement the overlay reads ---------- */
// The exact request that failed live: pixel sizes with no unit word.
// The validator must read a bare value over 100 as pixels (a percent
// placement can never exceed 100) and accept the model's converted
// percentages, instead of demanding an impossible "width 960%".
const moveProject=applyBuildChanges(project([]),{newTools:[{type:'plinko',name:'Plinko',config:{slots:['10','50','100']},connect:true}]}).project;
const moveId=moveProject.gameTools[0].id;
const moveChanges={gameTools:[{id:moveId,config:{placement:{x:0,y:0,width:50,height:50}}}]};
validateExplicitSettings('Move Plinko to x=0, y=0, width 960, height 540',{reply:'Done',changes:moveChanges});
validateExplicitSettings('Move Plinko to x=0, y=0, 960x540',{reply:'Done',changes:moveChanges});
validateExplicitSettings('Move Plinko to x=0%, y=0%, width 50%, height 50%',{reply:'Done',changes:moveChanges});
// A genuinely wrong saved placement is still refused.
assert.throws(()=>validateExplicitSettings('Move Plinko to x=0, y=0, width 960, height 540',{reply:'Done',changes:{gameTools:[{id:moveId,config:{placement:{x:0,y:0,width:25,height:50}}}]}}),'a saved placement that is not the requested size is still refused');
// Applying the move: the tool's placement changes, the overlay reads
// exactly it (no centering offset), and the game's button result —
// the second copy of the placement — moves with it.
const moved=applyBuildChanges(moveProject,moveChanges).project;
const movedTool=moved.gameTools.find(t=>t.id===moveId);
assert.equal(JSON.stringify(movedTool.config.placement),JSON.stringify({x:0,y:0,width:50,height:50}),'a Jewel move edit updates the tool placement');
const movedStyle=overlayToolPlacement(movedTool);
assert.equal(movedStyle.left,'0%');assert.equal(movedStyle.top,'0%');assert.equal(movedStyle.width,'50%');assert.equal(movedStyle.height,'50%');
assert.equal(movedStyle.transform,'none','a placed tool renders exactly at its placement — the class centering transform is cleared');
const dropButton=moved.controls.find(c=>c.action===`tool.${moveId}`);
assert(dropButton&&dropButton.overlayResult.x===0&&dropButton.overlayResult.y===0&&dropButton.overlayResult.width===50&&dropButton.overlayResult.height===50,'the button shown result moves with the tool placement');
// The reverse aim also lands: a move stated on the button's shown
// result (the documented path for triggered items) moves the
// standing game itself.
const movedViaButton=applyBuildChanges(moveProject,{controls:[{id:dropButton.id,overlayResult:{x:51,y:2,width:48,height:46}}]}).project;
assert.equal(JSON.stringify(movedViaButton.gameTools.find(t=>t.id===moveId).config.placement),JSON.stringify({x:51,y:2,width:48,height:46}),'a move stated on the button result lands on the standing game');
// Jewel's receipt reports the move with real canvas numbers.
const {detailedChangeLines}=loadModule('lib/jewel-change-summary.ts');
const receipt=detailedChangeLines(moveProject,moved);
assert(receipt.some(line=>line.includes('Plinko')&&line.includes('960')&&line.includes('540')),'the change receipt names the tool move in canvas pixels');
console.log('PASS: the exact move that failed live now validates and lands — tool placement, overlay style and button result agree, and the receipt reports it.');

/* ---------- (g) Set the Stage: standing games are directly draggable ---------- */
const stageReview=read('components/StageReview.tsx');
assert(stageReview.includes('standingDragTools'),'Set the Stage computes the standing games drag set');
assert(stageReview.includes("standingPlacementTypes.includes(t.type)"),'the drag set is the standing placement types');
assert(stageReview.includes("key={'standing-' + t.id}"),'every standing game renders its own always-present drag frame in Set the Stage');
assert(stageReview.includes('!standingDragTools.some(t => t.id === tool.id)'),'the selected-tool frame does not duplicate a standing game frame');
console.log('PASS: standing games have their own drag frames in Set the Stage, the same way boards and assets do.');
