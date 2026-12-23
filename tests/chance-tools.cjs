const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const exportsObject={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/ChanceTools.tsx','utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:exportsObject,require:id=>id.endsWith('.css')?{}:require(id),Math});
const {WheelDisplay,DiceDisplay,CoinDisplay,wheelRotation}=exportsObject;
for(const count of [2,3,5,8,25])for(let winner=0;winner<count;winner++){const center=(winner+.5)*360/count;assert(Math.abs((center+wheelRotation(winner,count,1))%360)<1e-8,'winner must land exactly under the fixed pointer');}
let html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:['A','B','C'],result:'C',elapsed:4000,faceSrc:'/game-art/wheel-face-default.jpg'}));assert(html.includes('Wheel landed on C'));assert(!html.includes('>C</strong>'));
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:['A','B'],result:'B',elapsed:200,faceSrc:'/game-art/wheel-face-default.jpg'}));assert(html.includes('Spinning…'));assert(!html.includes('>B</strong>'));
for(let value=1;value<=6;value++){html=renderToStaticMarkup(React.createElement(DiceDisplay,{result:value,sides:6,elapsed:1400}));assert.equal((html.match(/class="pip"/g)||[]).length,value);assert(html.includes('Result: '+value));}
html=renderToStaticMarkup(React.createElement(DiceDisplay,{result:17,sides:20,elapsed:1400}));assert(html.includes('20-sided die: 17'));
console.log('PASS: every segment lands on the pointer; wheel result stays hidden during spin; all six pip faces match results; larger dice preserve their selected result.');


const {coinOutcome}=require('./load.cjs')('lib/coin-toss.ts');
assert.equal(coinOutcome(0),'Heads');assert.equal(coinOutcome(1),'Tails');assert.equal(coinOutcome(4294967294),'Heads');assert.equal(coinOutcome(4294967295),'Tails');
for(const result of ['Heads','Tails']){
 html=renderToStaticMarkup(React.createElement(CoinDisplay,{result,elapsed:200}));assert(html.includes('Flipping…'));assert(!html.includes('Coin landed on'));
 html=renderToStaticMarkup(React.createElement(CoinDisplay,{result,elapsed:1800}));assert(html.includes('Coin landed on '+result));assert(html.includes('>'+result+'</strong>'));
}
console.log('PASS: both coin outcomes; selected result is hidden during the flip and revealed afterward.');

// Yippee Ki Yay wheel (2026-12-17): the wheel showed 1 TRIVIA, 2 MOVIE,
// 3 PICK 5, 4 T.V. THEMES, 5 W U RATHER, 6 MUSIC — the wrong labels in
// the wrong order. The locked order is 1 TRIVIA, 2 PICK FIVE, 3 TV THEME
// SONGS, 4 MOVIE CLIP, 5 WOULD YOU RATHER, 6 NAME THAT ARTIST, and the
// heal canonicalizes any recognizable spelling of those six into it.
// Hazard wheels carry the Die Hard aesthetic (Jessica, 2026-12-17
// 17:43 CST): gunmetal steel, TEAM-header red, dark brass — NOT simply
// black. Since 2026-12-17 19:56 CST the disc itself is GENERATED face
// artwork (lib/chance-art: wheelFaceArtUrl) — the materials, texture,
// sheen, and hazard rim live in the face, with only the thin dividers
// and live labels drawn over it — never flat code-drawn wedges, which
// Jessica rejected as tacky. "Total spins" counts every spin.
const {canonicalWheelSegments,repairWheelSegments,YIPPEE_WHEEL_SEGMENTS}=require('./load.cjs')('lib/wheel-segments.ts');
const wrongOrder=['Trivia','Movie','Pick 5','T.V. Themes','W U Rather','Music'];
assert.deepEqual([...canonicalWheelSegments(wrongOrder)], [...YIPPEE_WHEEL_SEGMENTS], 'the saved wrong labels and order canonicalize to the locked order');
assert.deepEqual([...canonicalWheelSegments(['TRIVIA','PICK FIVE','TV THEME SONGS','MOVIE CLIP','WOULD YOU RATHER','NAME THAT ARTIST'])], [...YIPPEE_WHEEL_SEGMENTS], 'the locked order canonicalizes to itself');
assert.equal(canonicalWheelSegments(['Trivia','Movie']), null, 'a partial list is never rewritten');
assert.equal(canonicalWheelSegments(['Trivia','Trivia','Pick Five','TV Theme Songs','Movie Clip','Would You Rather']), null, 'a duplicated segment is never rewritten');
assert.equal(canonicalWheelSegments(['A','B','C','D','E','F']), null, 'another game\u2019s wheel is never rewritten');
assert.equal(canonicalWheelSegments(['Trivia','Pick Five','TV Theme Songs','Movie Clip','Would You Rather','Name That Artist','Bonus']), null, 'seven segments are never rewritten');
{
 const wheelProject={id:'p',gameTools:[
  {id:'w1',type:'wheel',name:'Game Wheel',enabled:true,config:{segments:wrongOrder}},
  {id:'w2',type:'wheel',name:'Other Wheel',enabled:true,config:{segments:['A','B','C']}},
  {id:'t1',type:'question-card',name:'Trivia',enabled:true,config:{}},
 ]};
 const repairedWheel=repairWheelSegments(wheelProject);
 assert.deepEqual([...repairedWheel.gameTools[0].config.segments], [...YIPPEE_WHEEL_SEGMENTS], 'the Yippee wheel is rewritten to the locked order');
 assert.equal(repairedWheel.gameTools[1], wheelProject.gameTools[1], 'another wheel in the same project is untouched');
 assert.equal(repairedWheel.gameTools[2], wheelProject.gameTools[2], 'a non-wheel tool is untouched');
 assert.equal(repairWheelSegments(repairedWheel), repairedWheel, 'repairing a repaired project changes nothing');
}
const six=[...YIPPEE_WHEEL_SEGMENTS];
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:4000,spinCount:2,faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(!html.includes('LANDED CATEGORY'),'a landed wheel shows no landed-category text below it (Jessica, 2026-12-22)');
assert(!html.includes('>PICK FIVE</strong>'),'a landed wheel shows no result name below it');
assert(html.includes('Total spins: 2'),'two spins read as Total spins: 2, not 1');
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:4000,spinCount:1,faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(html.includes('Total spins: 1'));
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:4000,spinCount:0,faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(!html.includes('Total spins'),'no spins yet shows no counter');
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:200,spinCount:2,faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(html.includes('Spinning\u2026'),'the result stays hidden while spinning');
assert(!html.includes('Total spins'),'the counter stays hidden while spinning');
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:4000,variant:'hazard',faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(!(html.match(/fill="#111111"/g)||[]).length,'a hazard wheel is not simply black');
assert(!html.includes('url(#wheel-hazard-steel)')&&!html.includes('url(#wheel-hazard-red)')&&!html.includes('url(#wheel-hazard-brass)'),'a hazard wheel has no flat code-drawn metallic wedges — the generated face carries the materials');
assert(!html.includes('url(#wheel-hazard)'),'a hazard wheel has no painted hazard-stripe rim — the rim is in the generated face');
assert(html.includes('wheel-face-clip')&&html.includes('href="/game-art/wheel-face-default.jpg"'),'the generated face art is clipped to the disc');
assert(html.includes('url(#wheel-hub-hazard)'),'a hazard wheel has the red hub');
html=renderToStaticMarkup(React.createElement(WheelDisplay,{entries:six,result:'PICK FIVE',elapsed:4000,faceSrc:'/game-art/wheel-face-default.jpg'}));
assert(!(html.match(/fill="#111111"/g)||[]).length,'a classic wheel keeps its colours');
console.log('PASS: the Yippee wheel canonicalizes to the locked labels and order, hazard wheels carry the Die Hard aesthetic as generated face artwork (steel, red, brass — not simply black, never flat wedges), and Total spins counts every spin.');
