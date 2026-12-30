const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),ts=require('typescript'),path=require('path'),load=require('./load.cjs');
const {JSDOM}=require('jsdom'),dom=new JSDOM('<!doctype html><main id="root"></main><main id="player-root"></main>',{url:'https://example.test'});global.window=dom.window;global.document=dom.window.document;global.HTMLElement=dom.window.HTMLElement;global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react'),{createRoot}=require('react-dom/client');dom.window.HTMLElement.prototype.setPointerCapture=function(){};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// ---- Part A: the sticker rules live in lib/youtube.ts --------------------
const youtube=load('lib/youtube.ts');
assert.equal(youtube.YOUTUBE_FRAME_ART,'/game-art/yippee-ki-yay-youtube-frame.png');
assert.equal(youtube.YOUTUBE_BOW_STICKER_ART,'/game-art/die-hard-gift-bow-sticker.png');
assert(fs.existsSync('public/game-art/yippee-ki-yay-youtube-frame.png'),'YouTube frame art is shipped with the site');
assert(fs.existsSync('public/game-art/die-hard-gift-bow-sticker.png'),'bow sticker art is shipped with the site');
const bow=youtube.defaultYoutubeSticker;
assert(bow.x<=5 && bow.y>=50,'default bow sticker sits bottom-left, where YouTube puts the video title');
assert(bow.width>0 && bow.height>0 && bow.x+bow.width<=100 && bow.y+bow.height<=100,'default bow sticker stays inside the clip box');
// Bow art is 1434x856; on a 16:9 clip the default keeps that shape.
assert(Math.abs(bow.width*16/(bow.height*9)-1434/856)<0.05,'default bow sticker keeps the bow art shape');
assert.deepEqual(youtube.safeYoutubeSticker(null),bow,'no sticker placement means the default');
assert.deepEqual(JSON.parse(JSON.stringify(youtube.safeYoutubeSticker({x:-10,y:200,width:500,height:0}))),{x:0,y:95,width:100,height:5},'sticker placement is clamped inside the clip box');
// The frame and the bow sticker are a package with the clip — never
// always-on overlay layers (staging test, 2026-12-17): a placed copy
// of either in the project must not render as a standing layer.
assert.equal(youtube.isYoutubePackageArt('/game-art/yippee-ki-yay-youtube-frame.png'),true,'the YouTube frame art is package art');
assert.equal(youtube.isYoutubePackageArt('/game-art/die-hard-gift-bow-sticker.png'),true,'the bow sticker art is package art');
assert.equal(youtube.isYoutubePackageArt('https://cdn.example.test/yippee-ki-yay-youtube-frame.png'),true,'a hosted copy of the frame art is package art too');
assert.equal(youtube.isYoutubePackageArt('/game-art/yippee-ki-yay-frame-with-scoreboards.jpg'),false,'the question-card frame is not YouTube package art');
assert.equal(youtube.isYoutubePackageArt('/videos/backdrop.mp4'),false,'the looping backdrop is not YouTube package art');
assert.equal(youtube.isYoutubePackageArt(null),false,'a missing url is not package art');

// The live route stages the package (a pause state, not a new action kind)
// and stores the sticker; the overlay clears the package when it ends.
const liveRoute=fs.readFileSync('app/api/live/[slug]/route.ts','utf8');
assert(liveRoute.includes('"stage"'),'live route accepts the stage action');
assert(liveRoute.includes('safeYoutubeSticker(body.youtube.sticker)'),'live route stores the placed sticker with the clip');
assert(liveRoute.includes('action === "stage" ? "pause" : "play"'),'a staged package lands paused');
const overlayPage=fs.readFileSync('app/published/[slug]/overlay/page.tsx','utf8');
assert(overlayPage.includes('onStatus={(feedback)=>{ if (feedback.status === "ended") setYoutubeState(null); }}'),'overlay clears the YouTube package when the clip ends, reverting to the looping backdrop');
assert(overlayPage.includes('isYoutubePackageArt(asset.url)'),'the published overlay never renders YouTube package art as a standing layer asset');
const stageReview=fs.readFileSync('components/StageReview.tsx','utf8');
assert(stageReview.includes('isYoutubePackageArt(a.url)'),'the staging overlay never renders YouTube package art as a standing layer asset');
// The video card lives on the dashboard all the time (Jessica,
// 2026-12-17): the host finds the video there and pushes it, every
// time a video is added — it is never gated behind opening it, and
// it can never be dismissed from the host dashboard.
assert(stageReview.includes('{youtube && ('),'the rehearsal dashboard always shows the YouTube panel while an enabled YouTube tool exists');
assert(!stageReview.includes('youtubeOpen'),'the rehearsal dashboard no longer gates the YouTube panel behind opening it');
const publishedDash=fs.readFileSync('app/published/[slug]/page.tsx','utf8');
assert(publishedDash.includes('{project.gameTools.some(t=>t.type==="youtube"&&t.enabled) && <section className="dash-remote-module">'),'the live host dashboard always shows the YouTube panel while an enabled YouTube tool exists');
assert(!publishedDash.includes('showYoutube'),'the live host dashboard no longer gates the YouTube panel behind opening it');
assert(!publishedDash.includes('Close dashboard panel'),'the live host dashboard cannot dismiss the video card');
const playerSource=fs.readFileSync('components/YouTubeOverlayPlayer.tsx','utf8');
assert(playerSource.includes('YOUTUBE_FRAME_ART') && playerSource.includes('YOUTUBE_BOW_STICKER_ART'),'overlay player renders the frame and the bow sticker');
assert(!playerSource.includes('Scoreboard') && !playerSource.includes('type==="scoreboard"'),'no scoreboard rides with the YouTube frame');
// Autoplay with sound is blocked by the browser when the overlay page
// itself has had no user gesture (the host's clicks land on the
// dashboard, a different page) — so the player tries with sound first
// and falls back to muted playback the moment the browser blocks it
// (staging test, 2026-12-17: "blocked playback", clip stuck paused
// at 0:00). What it NEVER does is unmute on the autoplay path:
// Chrome pauses a video unmuted without a user gesture
// (developer.chrome.com/blog/autoplay-2/), so an on-playing unmute
// would stop the clip it just started — the first version of this
// fix did exactly that and had to be corrected. The only
// programmatic unmutes are the three below, each under a real
// gesture or with a self-heal: (1) the dashboard monitor's private
// play, inside the host's own click; (2) a gesture ON the overlay
// document itself (the host clicking the overlay — OBS Interact or a
// browser tab), which IS activation; (3) a host-pressed "Enable
// audio on overlay", which tries sound once and restores muted
// playback at once if Chrome pauses the clip for it.
assert(playerSource.includes('autoplay: latest.current?.backstage ? 0 : 1'),'the player tries autoplay once the clip is displayed, so the clip can begin — and stays paused while a Clip Card is prepared backstage, so it loads invisibly and waits for the host to display it');
assert(playerSource.includes('mute: (forceMutedRef.current || latest.current?.startMuted === true) ? 1 : 0'),'the player tries with sound when the host asked for it, muted when asked — or when the surface is force-muted, as the silent published overlay is');
const blockedHandler=playerSource.slice(playerSource.indexOf('onAutoplayBlocked'));
assert(blockedHandler.includes('player.current?.mute()') && blockedHandler.includes('player.current?.playVideo()') && blockedHandler.includes('report("playing-muted")'),'a blocked audible start falls back to muted playback at once, honestly reported — never a frozen clip');
const stateChangeHandler=playerSource.slice(playerSource.indexOf('onStateChange'),playerSource.indexOf('onAutoplayBlocked'));
assert(!stateChangeHandler.includes('unMute'),'playing never unmutes programmatically — that would pause the clip');
const unmuteUses=(playerSource.match(/\.unMute\(\)/g)||[]).length;
assert.equal(unmuteUses,3,'programmatic unmute happens only three ways: the dashboard monitor private play (a dashboard gesture), a gesture on the overlay document itself (an overlay gesture), and a host-requested Enable audio attempt with a self-heal');
assert(playerSource.includes('unmuteRequestedAt'),'the player watches for the host Enable audio request on the state');
assert(playerSource.includes('unmuteHealAt'),'a refused Enable audio attempt restores muted playback instead of freezing the clip');
assert(playerSource.includes('addEventListener("pointerdown"'),'a gesture on the overlay document can enable sound');
const hostPanel=fs.readFileSync('components/YouTubeHostPanel.tsx','utf8');
assert(!hostPanel.includes('browser source playback permission'),'the blocked status no longer points at a permission that does not exist');
assert(hostPanel.includes('Sound cannot be switched on from this dashboard'),'the muted status says plainly that sound cannot be switched on from the dashboard');
assert(hostPanel.includes('Enable audio on overlay'),'the dashboard offers Enable audio on overlay when a clip is playing muted');

// ---- Part B: dashboard preview, sticker adjust, push-all-at-once, play ---
const cache={};
function compile(file){if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:id=>id==='react'?React:id==='react/jsx-runtime'?require(id):id.endsWith('.css')?{}:id.startsWith('../lib/')?load('lib/'+path.basename(id)+'.ts'):id==='./YouTubeOverlayPlayer'?{default:()=>React.createElement('div',{'data-private-player':true})}:compile(path.join(path.dirname(file),id+'.tsx')),fetch:async()=>({ok:true,json:async()=>({videos:[{id:'abcdefghijk',title:'Selected video',channel:'Test',thumbnail:'https://example.test/thumb.jpg',durationSeconds:120}]})}),crypto:require('node:crypto').webcrypto,Intl,URLSearchParams,setTimeout,clearTimeout,setInterval,clearInterval,console,window:dom.window,document:dom.window.document});return exports;}
const Host=compile('components/YouTubeHostPanel.tsx').default;
const commands=[];let audience=null;
function HostWrapper(){const [state,setState]=React.useState(null);audience=state;return React.createElement(Host,{onCommand:async command=>{commands.push(command);const next={...command,action:command.action==='stage'?'pause':command.action,videoId:'abcdefghijk',title:'Selected video',durationSeconds:120,position:0,at:Date.now(),playbackId:'test'};setState(next);return next;}});}
const root=createRoot(document.getElementById('root'));const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
async function click(text){assert(button(text),text);await React.act(async()=>button(text).click());}
async function pointer(el,type,x,y){const event=new dom.window.Event(type,{bubbles:true});Object.assign(event,{clientX:x,clientY:y,pointerId:1});await React.act(async()=>el.dispatchEvent(event));}
(async()=>{
await React.act(async()=>root.render(React.createElement(HostWrapper)));
assert(button('Play package on overlay').disabled,'no package play control before a package is pushed');
const input=document.querySelector('input[placeholder="Song, artist, video or topic"]');await React.act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,'music');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});await click('Search');await React.act(async()=>document.querySelector('.youtube-results button').click());
const canvas=document.querySelector('.youtube-placement-canvas');assert(canvas,'search result shows in its frame on the dashboard');
// The preview is the framed clip: frame art behind, thumbnail in its place.
assert(document.querySelector('.youtube-frame-art')?.getAttribute('src')?.includes('yippee-ki-yay-youtube-frame.png'),'dashboard preview shows the YouTube frame');
const stickerImg=document.querySelector('.youtube-bow-sticker');assert(stickerImg?.getAttribute('src')?.includes('die-hard-gift-bow-sticker.png'),'dashboard preview shows the bow sticker over the clip');
assert.equal(stickerImg.style.left,'1%','bow sticker starts bottom-left of the clip');
assert.equal(commands.length,0,'choosing a result sends nothing to the overlay');
const thumb=document.querySelector('.youtube-placement-thumbnail');thumb.getBoundingClientRect=()=>({width:768,height:432,left:0,top:0});
const move=document.querySelector('[aria-label="Move Bow sticker"]');assert(move,'bow sticker has a move handle on the dashboard');
await pointer(move,'pointerdown',100,100);await pointer(move,'pointermove',196,100);await pointer(move,'pointerup',196,100);
assert.equal(document.querySelector('.youtube-bow-sticker').style.left,'13.5%','dragging the bow sticker moves it over the title');
assert.equal(commands.length,0,'sticker edits stay private on the dashboard');
await click('Push package to overlay (paused)');
assert.equal(commands.length,1,'push sends exactly one overlay command');
assert.equal(commands[0].action,'stage','push stages the package, it does not play it');
assert.deepEqual(JSON.parse(JSON.stringify(commands[0].sticker)),{x:13.5,y:64,width:32,height:34},'push carries the sticker exactly as placed');
assert(commands[0].placement && commands[0].videoId==='abcdefghijk','push carries the clip and its placement with the sticker, all at once');
assert(!button('Play package on overlay').disabled,'a pushed, paused package has a play control on the dashboard');
await click('Play package on overlay');
assert.equal(commands.length,2);assert.equal(commands[1].action,'resume','the package play control starts the paused package');
await React.act(async()=>root.unmount());

// ---- Part C: overlay player — frame + sticker only while a clip plays ---
const players=[];
class FakePlayer{
  constructor(element,options){this.options=options;this._state=-1;this.muted=false;this.playCalls=0;players.push(this);setTimeout(()=>options.events.onReady(),0);}
  playVideo(){this.playCalls++;this._state=1;this.options.events.onStateChange({data:1});}
  pauseVideo(){this._state=2;this.options.events.onStateChange({data:2});}
  stopVideo(){this._state=0;this.options.events.onStateChange({data:0});}
  mute(){this.muted=true;} unMute(){this.muted=false;} isMuted(){return this.muted;} setVolume(){} getCurrentTime(){return 0;} getPlayerState(){return this._state;} seekTo(){} loadVideoById(){} cueVideoById(){} destroy(){}
}
dom.window.YT={Player:FakePlayer};
const Player=compile('components/YouTubeOverlayPlayer.tsx').default;
const statuses=[];
const playing={action:'play',videoId:'abcdefghijk',title:'Selected video',start:0,end:null,position:0,at:Date.now(),volume:80,placement:{x:10,y:20,width:80,height:60},playbackId:'p1',sticker:{x:1,y:64,width:32,height:34}};
const playerRoot=createRoot(document.getElementById('player-root'));
await React.act(async()=>{playerRoot.render(React.createElement(Player,{state:playing,slug:'test-slug',onStatus:feedback=>statuses.push(feedback.status)}));});
// The fake player becomes ready on its own timer; poll until it reports
// playing (fixed sleeps are too short when the machine is busy).
let waited=0;while(!statuses.includes('playing')&&waited<10000){await React.act(async()=>{await sleep(100);});waited+=100;}
const section=document.querySelector('[aria-label="YouTube overlay player"]');assert(section,'playing clip renders the overlay package');
assert(section.querySelector('img[src*="yippee-ki-yay-youtube-frame.png"]'),'frame shows while a clip is playing');
const overlaySticker=section.querySelector('img[src*="die-hard-gift-bow-sticker.png"]');assert(overlaySticker,'bow sticker shows with the clip, on top of the video');
assert.equal(overlaySticker.style.left,'10.8%','sticker sits at the clip bottom-left on the overlay');
assert.equal(overlaySticker.style.top,'58.4%');
assert.equal(overlaySticker.style.width,'25.6%');
assert(!/scoreboard/i.test(section.textContent),'no scoreboard with the YouTube frame');
// The timer IS allowed on the clip card now (Jessica, 2026-12-20:
// the timer video plays in the clip card's own timer screen) —
// but only there, never on the bare frame with no clip card.
assert(!section.querySelector('video[aria-label*="Timer video"]'),'no timer video on the bare YouTube frame');
assert(statuses.includes('playing'),'clip reports playing');
// A blocked audible start falls back to muted playback at once:
// the browser refuses sound, the player mutes and plays, and the
// dashboard hears "playing-muted" — never a clip frozen at 0:00.
const playCallsBefore=players[0].playCalls;
await React.act(async()=>{players[0].options.events.onAutoplayBlocked();});
assert.equal(players[0].muted,true,'the blocked fallback mutes the player');
assert(players[0].playCalls>playCallsBefore,'the blocked fallback plays the muted clip');
assert(statuses.includes('playing-muted'),'the blocked fallback reports muted playback, honestly');
// Sound, path one: a gesture ON the overlay document itself is
// activation, so it unmutes the muted clip and the clip keeps
// playing — with sound.
await React.act(async()=>{document.dispatchEvent(new dom.window.Event('pointerdown',{bubbles:true}));});
assert.equal(players[0].muted,false,'a gesture on the overlay unmutes the playing clip');
assert.equal(statuses[statuses.length-1],'playing','the gesture-unmuted clip reports playing, with sound');
// Sound, path two: the host presses Enable audio on overlay. A
// fresh clip (new playback) is blocked to muted again, then the
// server request tries sound once.
await React.act(async()=>{playerRoot.render(React.createElement(Player,{state:{...playing,playbackId:'p2',at:Date.now()},slug:'test-slug',onStatus:feedback=>statuses.push(feedback.status)}));});
waited=0;while(players.length<2&&waited<10000){await React.act(async()=>{await sleep(100);});waited+=100;}
await React.act(async()=>{players[1].options.events.onAutoplayBlocked();});
assert.equal(players[1].muted,true,'the second clip falls back to muted playback too');
await React.act(async()=>{playerRoot.render(React.createElement(Player,{state:{...playing,playbackId:'p2',at:Date.now(),unmuteRequestedAt:Date.now()},slug:'test-slug',onStatus:feedback=>statuses.push(feedback.status)}));});
assert.equal(players[1].muted,false,'the Enable audio request unmutes the playing clip');
// If Chrome refuses that unmute by pausing the clip, the player
// restores muted playback at once instead of leaving the show
// silent AND frozen.
await React.act(async()=>{players[1].pauseVideo();});
waited=0;while(!(players[1].muted===true&&players[1].getPlayerState()===1)&&waited<5000){await React.act(async()=>{await sleep(100);});waited+=100;}
assert.equal(players[1].muted,true,'a refused unmute restores muted playback');
assert.equal(players[1].getPlayerState(),1,'the restored clip is playing again, muted');
assert.equal(statuses[statuses.length-1],'playing-muted','the restored clip reports muted playback, honestly');
// The clip finishes: the whole package hides, the backdrop shows again.
await React.act(async()=>{players[1].options.events.onStateChange({data:0});});
assert.equal(section.style.display,'none','frame and sticker hide the moment the clip finishes');
assert(statuses.includes('ended'),'clip reports ended');
await React.act(async()=>{playerRoot.render(React.createElement(Player,{state:null,slug:'test-slug'}));});
assert(!document.querySelector('[aria-label="YouTube overlay player"]'),'no clip playing means no frame on the overlay at all');
await React.act(async()=>{playerRoot.render(React.createElement(Player,{state:{...playing,action:'stop'},slug:'test-slug'}));});
assert(!document.querySelector('[aria-label="YouTube overlay player"]'),'a stopped clip leaves no frame behind');
await React.act(async()=>playerRoot.unmount());
dom.window.close();
console.log('PASS: YouTube frame and bow sticker are a package with the clip only — frame absent with no clip, frame + sticker present while playing, no timer/scoreboard with it, package hides when the clip ends, and the dashboard previews the framed clip, adjusts the sticker privately, pushes the package paused, then plays it from the dashboard.');})().catch(e=>{console.error(e);process.exitCode=1;});
