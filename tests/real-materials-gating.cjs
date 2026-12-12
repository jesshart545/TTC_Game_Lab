const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./load.cjs');
const {realProjectTools,toolHasRealContent}=load('lib/tool-content.ts');
const guide=load('lib/build-guide.ts');

// Real-materials gating (Jessica, 2026-12-12): the Library holds only
// what actually exists in the game — the same gating PR #253 gave the
// drawer and the workshop panel now applies to every other listing of
// tools, pools, packages and slides. Blank, never-asked-for tools never
// appear as rows; YouTube is a private dashboard search panel, never a
// tool to list or count.

// --- The gating itself: blank tools drop out, real ones stay. ---
const project={
  gameTools:[
    {id:'yt',type:'youtube',name:'YouTube',enabled:true,inToolbox:true,config:{}},
    {id:'blank-wheel',type:'wheel',name:'Wheel',enabled:true,inToolbox:true,config:{segments:['Prize','Challenge','Bonus','Mystery']}},
    {id:'real-wheel',type:'wheel',name:'Prize Wheel',enabled:true,inToolbox:true,config:{segments:['Alpha','Beta','Gamma']}},
    {id:'scores',type:'scoreboard',name:'Scores',enabled:true,inToolbox:true,config:{}},
    {id:'blank-board',type:'blank-board',name:'Board',enabled:true,inToolbox:true,config:{}},
    {id:'blank-pool',type:'card-list',name:'Empty Pool',enabled:true,inToolbox:true,config:{cards:[],entries:[]}},
    {id:'pool',type:'card-list',name:'Pool',enabled:true,inToolbox:true,config:{cards:[{id:'c1',text:'Alpha'}],entries:[]}},
  ],
  compositions:[
    {id:'empty-comp',name:'Empty package',duration:0,clips:[]},
    {id:'comp',name:'Intro package',duration:10,clips:[{id:'clip-1'}]},
  ],
  assets:[],controls:[],
};
assert.deepEqual(realProjectTools(project).map(t=>t.id),['yt','real-wheel','scores','pool'],'only tools with real content in them list — the stock wheel, the blank board and the empty pool do not');
assert.equal(toolHasRealContent(project,project.gameTools[0]),true,'YouTube itself is real content; it is excluded from listings by the youtube filter, not by the content test');

// --- Build guide: tools gated, compositions need clips. ---
assert.equal(guide.creationsForType(project,'wheel').length,1,'only the wheel with its own segments is offered');
assert.equal(guide.creationsForType(project,'wheel')[0].id,'real-wheel');
assert.equal(guide.creationsForType(project,'card-list').length,1,'only the pool holding cards is offered');
assert.equal(guide.creationsForType(project,'composition').length,1,'only the package holding clips is offered');
assert.equal(guide.creationsForType(project,'composition')[0].id,'comp');

// --- Every listing applies the same gating (source holds the call). ---
const gameshowSteps=fs.readFileSync('components/GameshowSteps.tsx','utf8');
assert(gameshowSteps.includes('realProjectTools(project).filter(tool => tool.type !== "youtube")'),'the gameshow toolbox lists real tools only, never YouTube');
assert(gameshowSteps.includes("(project.compositions || []).filter(comp => (comp.clips || []).length > 0)"),'the gameshow toolbox lists only packages holding clips');
const talkSteps=fs.readFileSync('components/TalkshowSteps.tsx','utf8');
assert(talkSteps.includes('realProjectTools(project).filter(tool => TALK_TOOL_TYPES.includes(tool.type))'),'the talk missed step lists real talk tools only');
assert(!talkSteps.includes('if (tool.type === "youtube") out.push({ kind: "youtube"'),'no YouTube slide candidate is offered in the talk deck');
assert(talkSteps.includes("if ((comp.clips || []).length === 0) continue;"),'the talk deck offers only packages holding clips');
const talkStage=fs.readFileSync('components/TalkshowStage.tsx','utf8');
assert(talkStage.includes('realProjectTools(project).filter(tool => TALK_TOOL_TYPES.includes(tool.type))'),'the talk stage missed shelf lists real talk tools only');
const buildSpace=fs.readFileSync('components/BuildSpace.tsx','utf8');
assert(buildSpace.includes('t.type==="card-list"&&toolHasRealContent(project,t)'),'the Stage Library card pools list only pools holding cards');
assert(!buildSpace.includes('["templates","Templates"]') && !buildSpace.includes('{libraryFamily==="templates"'),'no Templates tab inside the Set the Stage Library');
assert(buildSpace.includes('!["image","video","audio","youtube"].includes(t.id)'),'YouTube is not listed among the Stage Library features');
assert(buildSpace.includes('!["image","video","audio","composition","question-card","blank-card","youtube"].includes(t.id)'),'YouTube has no create button in the Stage Library tools tab');
const stageReview=fs.readFileSync('components/StageReview.tsx','utf8');
assert(stageReview.includes('(t.inToolbox && t.type === "wheel" && toolHasRealContent(project, t))'),'the review surface shows a wheel panel only for a wheel with real content');
assert(stageReview.includes('t.type === "wheel" && toolHasRealContent(project, t)'),'the review dashboard lists only wheels with real content');
const panel=fs.readFileSync('components/WorkshopAssetsPanel.tsx','utf8');
assert(panel.includes('pool.assetKeys.includes(asset.storageKey || asset.name))).length'),'the workshop panel counts only pools holding files');
const poolManager=fs.readFileSync('components/AssetPoolManager.tsx','utf8');
assert(poolManager.includes('pools.filter(pool=>assets.some(asset=>pool.assetKeys.includes(key(asset))))'),'the pool manager tabs only pools holding files');
assert(!poolManager.includes('This pool is empty.'),'the empty-pool placeholder is gone');

// --- YouTube is out of the talk shelf, the gameshow demos, and the counts. ---
const talkPath=fs.readFileSync('lib/talkshow-path.ts','utf8');
assert(!talkPath.includes('"youtube"'),'YouTube is not a talk tool type');
const demos=fs.readFileSync('components/GameshowToolDemos.tsx','utf8');
assert(!demos.includes('"youtube"'),'YouTube has no tile in the gameshow tool demos');
const page=fs.readFileSync('app/project/[id]/page.tsx','utf8');
assert(page.includes('toolCount: project ? realProjectTools(project).filter(tool => tool.type !== "youtube").length : 0'),'Jewel\u2019s project tool count excludes YouTube and blank tools');
const published=fs.readFileSync('app/published/[slug]/page.tsx','utf8');
assert(published.includes('toolCount: project ? realProjectTools(project).filter(tool => tool.type !== "youtube").length : 0'),'Jewel\u2019s live tool count excludes YouTube and blank tools');

console.log('PASS: real-materials gating — every listing of tools, pools, packages and slides shows only what actually exists; YouTube is never listed or counted as a tool; the Templates tab is out of the Stage Library.');
