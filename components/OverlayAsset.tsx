"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectAsset } from "../lib/project";
import { displayAssetUrl } from "../lib/asset-store";
import { playWithSound } from "../lib/audio-unlock";
export function overlayAssetStyle(asset: ProjectAsset, background=false): CSSProperties {
 const e=asset.edits || {}, placement=e.placement;
 return { ...(background ? {position:"absolute",left:0,top:0,width:"100%",height:"100%",pointerEvents:"none"} : {}), objectFit:e.fit || "contain", ...(placement ? {position:"absolute",left:placement.x+"%",top:placement.y+"%",width:placement.width+"%",height:placement.height+"%",maxWidth:"none",maxHeight:"none",right:"auto",bottom:"auto"} : {}), transform:`translate(${e.offsetX||0}px,${e.offsetY||0}px) scale(${e.zoom||1}) rotate(${e.rotation||0}deg) scaleX(${e.flipX?-1:1}) scaleY(${e.flipY?-1:1})`,opacity:e.opacity??1,filter:`brightness(${e.brightness??100}%) contrast(${e.contrast??100}%) saturate(${e.saturation??100}%) blur(${e.blur??0}px)` };
}
export default function OverlayAsset({asset,background=false,className,playing=false,forceMuted=false}:{asset:ProjectAsset;background?:boolean;className?:string;playing?:boolean;forceMuted?:boolean}) {
 const [blocked,setBlocked]=useState(false),[failed,setFailed]=useState(false);
 // A stored URL stripped on save (the site keeps the storage key
 // and fetches a fresh URL on load) must not blank the media: a
 // server-stored asset resolves through the same-origin asset route.
 // The stored URL stays the primary when present — an anonymous
 // audience on the published overlay cannot use the route, so the
 // route only fills in when the stored URL is missing or fails to
 // load (unlike DrawnImage, which leads with the route because an
 // <img> can fall back on error; a failed route here would leave a
 // video black with no retry).
 const routeUrl=displayAssetUrl(asset);
 const [src,setSrc]=useState<string|undefined>(asset.url||routeUrl);
 const [fellBack,setFellBack]=useState(false);
 useEffect(()=>{setSrc(asset.url||routeUrl);setFellBack(false);},[asset.url,routeUrl]);
 const handleError=()=>{
  if(!fellBack&&routeUrl&&routeUrl!==src){setFellBack(true);setSrc(routeUrl);return;}
  if(!fellBack&&asset.url&&asset.url!==src){setFellBack(true);setSrc(asset.url);return;}
  setFailed(true);
 };
 // Muted fallback: when autoplay with sound is blocked, the video
 // sits paused on a black frame — the Game Start countdown played
 // but its numbers were never seen (re-test, 2026-12-17), because
 // OverlayAsset set sound on and play() was rejected with no
 // fallback. Muted autoplay is always allowed, so the fallback
 // plays the VISUALS (the countdown numbers) muted instead of
 // nothing; any gesture on the overlay document itself (a click,
 // or a key press) turns sound on at once, with no visible button
 // (Jessica, 2026-12-17 20:26) — the overlay shows only what the
 // user put on it, never an Enable audio button.
 const [mutedFallback,setMutedFallback]=useState(false);
 const userEnabledAudio=useRef(false);
 const lastUrl=useRef(src);
 const media=useRef<HTMLVideoElement & HTMLAudioElement>(null);
 const kind=(asset.type+" "+asset.name+" "+(asset.url||"").split("?")[0]).toLowerCase();
 const video=kind.includes("video") || /\.(mp4|webm|mov)(?:$|\s)/.test(kind),audio=kind.includes("audio") || /\.(mp3|wav|ogg)(?:$|\s)/.test(kind);
 const e=asset.edits||{};
 // Never autoplay by default. Callers pass playing for intentional playback (host trigger / explicit preview).
 const shouldPlay=playing;
 useEffect(()=>{
  const element=media.current;
  if(!element)return;
  // A new asset starts fresh: sound on, no fallback, no gesture.
  if(lastUrl.current!==src){lastUrl.current=src;setMutedFallback(false);userEnabledAudio.current=false;}
  element.volume=Math.max(0,Math.min(100,e.volume??80))/100;
  // forceMuted (Jessica, 2026-12-20 18:58 CST): the host muted the
  // background video loop from the dashboard. It mutes ONLY this
  // asset's sound — the video keeps playing visually — and it wins
  // over the asset's own sound flag and the muted fallback, so a
  // muted background stays muted until the host unmutes it.
  element.muted=!(e.sound??true)||mutedFallback||forceMuted;
  setFailed(false);
  if(shouldPlay){
   const soundOn=(e.sound??true)&&!forceMuted;
   if(!soundOn||mutedFallback){
     // Sound is intentionally off, or we are already in the muted
     // fallback: play muted (visuals), no unlock attempt.
     element.muted=true;
     void element.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));
   } else {
     // Sound is on: try with sound. playWithSound (lib/
     // audio-unlock.ts) falls back to muted visuals on block, so
     // the picture keeps playing instead of a black frame — and
     // the sound starts the instant the overlay is unlocked, with
     // no new trigger needed (the gesture listener below unmutes
     // it). A blocked play never consumes the attempt: every new
     // trigger retries with sound.
     void playWithSound(element, true).then((result)=>{
       if(result==="sounded"){ setMutedFallback(false); setBlocked(false); }
       else if(result==="muted"){ setMutedFallback(true); setBlocked(true); }
       else { setBlocked(true); }
     });
   }
  }else{
   element.pause();
   try{element.currentTime=0;}catch{}
   setBlocked(false);
  }
 },[e.volume,e.sound,src,shouldPlay,mutedFallback,forceMuted]);
 const enable=()=>{userEnabledAudio.current=true;setMutedFallback(false);const el=media.current;if(!el)return;const soundOn=(e.sound??true)&&!forceMuted;el.muted=!soundOn;if(!soundOn){ void el.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true)); return; } void playWithSound(el, true).then((result)=>{ if(result==="sounded")setBlocked(false); else setBlocked(true); });};
 // Sound on the overlay (Jessica, 2026-12-17 20:26): the audio must
 // PLAY — it must never sit behind an "Enable audio" button on the
 // audience overlay. The button is gone: it was UI the user never
 // put on the overlay, and it meant the audio was blocked until
 // someone clicked it. Instead, ANY gesture on the overlay document
 // itself — the host clicking the overlay in a browser tab, or
 // through OBS Interact — is activation, so it enables sound here
 // at once, with no visible UI. The muted fallback above still
 // keeps the visuals playing until then, and every new play
 // (a new asset, a dashboard trigger) tries with sound again.
 useEffect(()=>{
  if(!shouldPlay||!(blocked||mutedFallback))return;
  window.addEventListener("pointerdown",enable);
  window.addEventListener("keydown",enable);
  return ()=>{window.removeEventListener("pointerdown",enable);window.removeEventListener("keydown",enable);};
 },[shouldPlay,blocked,mutedFallback]);
 const notice=<>{failed&&<p role="alert">Unable to load {asset.name}. Check this media in Workshop.</p>}</>;

 const style=overlayAssetStyle(asset,background);
 if(video)return <><video ref={media} aria-label={asset.name} src={src} className={className} style={style} autoPlay={shouldPlay} playsInline loop={e.loop??background} muted={!(e.sound??true)||mutedFallback||forceMuted} preload={shouldPlay?"auto":"metadata"} onError={handleError}/>{notice}</>;
 if(audio)return <><audio ref={media} aria-label={asset.name} src={src} autoPlay={shouldPlay} loop={e.loop??false} muted={!(e.sound??true)||mutedFallback||forceMuted} preload={shouldPlay?"auto":"metadata"} onError={handleError}/>{notice}</>;
 return <img src={src} alt={asset.name} className={className} style={style} onError={handleError}/>;
}
