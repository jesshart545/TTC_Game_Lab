// Yippee Ki Yay only (Jessica, 2026-12-19): the YouTube search area must
// not offer a "push to overlay" or "play on overlay" option, because the
// reusable Clip Card button is the only way a clip reaches the overlay —
// stage the card backstage, then the Clip Card button shows it paused,
// plays it, hides it. Other game builds keep the direct controls.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),ts=require('typescript'),path=require('path'),load=require('./load.cjs');
const {JSDOM}=require('jsdom');const dom=new JSDOM('<!doctype html><html><body><main id="root"></main><main id="root2"></main></body></html>',{url:'https://example.test'});global.window=dom.window;global.document=dom.window.document;global.HTMLElement=dom.window.HTMLElement;global.IS_REACT_ACT_ENVIRONMENT=true;dom.window.HTMLElement.prototype.scrollIntoView=function(){};
const React=require('react'),{createRoot}=require('react-dom/client');
function compile(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:id=>id==='react'?React:id==='react/jsx-runtime'?require(id):id.startsWith('../lib/')?load('lib/'+path.basename(id)+'.ts'):deps[id]||{default:()=>null},crypto:require('node:crypto').webcrypto,fetch:async()=>{throw new Error('no fetch in test');},console,Intl,URLSearchParams,setTimeout,clearTimeout});return exports;}
const ClipCardMarker=()=>React.createElement('div',{'data-clip-card-panel':true},'Clip Card');
const Youtube=compile('components/YouTubeHostPanel.tsx',{'./YouTubeOverlayPlayer':{default:()=>React.createElement('div',{'data-private-player':true})},'./YouTubeClipCardPanel':{default:ClipCardMarker}}).default;
const placement={x:15,y:20,width:70,height:60};
const texts=container=>[...container.querySelectorAll('button')].map(b=>b.textContent);
(async()=>{
  // Yippee: the direct push/play options are gone; search, Clip Card panel and playback controls stay
  const c1=document.getElementById('root'),r1=createRoot(c1);
  await React.act(async()=>r1.render(React.createElement(Youtube,{hideDirectOverlayControls:true,canShow:true,placement})));
  const t1=texts(c1);
  for (const label of ['Push package to overlay (paused)','Play package on overlay','Play on overlay']) assert(!t1.includes(label),'Yippee must not show '+label);
  for (const label of ['Pause','Resume','Stop & hide']) assert(t1.includes(label),'Yippee keeps '+label);
  assert(c1.querySelector('[data-clip-card-panel]'),'Yippee still renders the Clip Card panel');
  assert(c1.querySelector('input[placeholder="Song, artist, video or topic"]'),'Yippee still has YouTube search');
  assert(!c1.querySelector('.youtube-host-panel').textContent.includes('push the framed package'),'Yippee header does not describe the removed push flow');
  assert(c1.querySelector('.youtube-host-panel').textContent.includes('Clip Card'),'Yippee header points at the Clip Card');
  await React.act(async()=>r1.unmount());
  // Other builds: the direct controls stay exactly as before
  const c2=document.getElementById('root2'),r2=createRoot(c2);
  await React.act(async()=>r2.render(React.createElement(Youtube,{canShow:true,placement})));
  const t2=texts(c2);
  for (const label of ['Push package to overlay (paused)','Play package on overlay','Play on overlay']) assert(t2.includes(label),'Other builds keep '+label);
  assert(c2.querySelector('[data-clip-card-panel]'),'Clip Card panel renders for other builds too');
  await React.act(async()=>r2.unmount());
  console.log('PASS: Yippee hides the YouTube push-to-overlay and play-on-overlay options (Clip Card button is the only way); other builds keep them.');
})().catch(error=>{console.error(error);process.exitCode=1;});
