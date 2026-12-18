"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectAsset } from "../lib/project";
export function overlayAssetStyle(asset: ProjectAsset, background=false): CSSProperties {
 const e=asset.edits || {}, placement=e.placement;
 return { ...(background ? {position:"absolute",left:0,top:0,width:"100%",height:"100%",pointerEvents:"none"} : {}), objectFit:e.fit || "contain", ...(placement ? {position:"absolute",left:placement.x+"%",top:placement.y+"%",width:placement.width+"%",height:placement.height+"%",maxWidth:"none",maxHeight:"none",right:"auto",bottom:"auto"} : {}), transform:`translate(${e.offsetX||0}px,${e.offsetY||0}px) scale(${e.zoom||1}) rotate(${e.rotation||0}deg) scaleX(${e.flipX?-1:1}) scaleY(${e.flipY?-1:1})`,opacity:e.opacity??1,filter:`brightness(${e.brightness??100}%) contrast(${e.contrast??100}%) saturate(${e.saturation??100}%) blur(${e.blur??0}px)` };
}
export default function OverlayAsset({asset,background=false,className,playing=false}:{asset:ProjectAsset;background?:boolean;className?:string;playing?:boolean}) {
 const [blocked,setBlocked]=useState(false),[failed,setFailed]=useState(false);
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
 const lastUrl=useRef(asset.url);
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
  if(lastUrl.current!==asset.url){lastUrl.current=asset.url;setMutedFallback(false);userEnabledAudio.current=false;}
  element.volume=Math.max(0,Math.min(100,e.volume??80))/100;
  element.muted=!(e.sound??true)||mutedFallback;
  setFailed(false);
  if(shouldPlay){
   void element.play().then(()=>setBlocked(false)).catch(()=>{
     // Autoplay with sound was blocked: fall back to muted so the
     // audience still sees the visuals, instead of a black frame.
     // The host enabling audio (a gesture) never re-mutes.
     if(userEnabledAudio.current||mutedFallback){setBlocked(true);return;}
     setMutedFallback(true);
   });
  }else{
   element.pause();
   try{element.currentTime=0;}catch{}
   setBlocked(false);
  }
 },[e.volume,e.sound,asset.url,shouldPlay,mutedFallback]);
 const enable=()=>{userEnabledAudio.current=true;setMutedFallback(false);const el=media.current;if(!el)return;el.muted=!(e.sound??true);void el.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));};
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
 if(video)return <><video ref={media} aria-label={asset.name} src={asset.url} className={className} style={style} autoPlay={shouldPlay} playsInline loop={e.loop??background} muted={!(e.sound??true)||mutedFallback} preload={shouldPlay?"auto":"metadata"} onError={()=>setFailed(true)}/>{notice}</>;
 if(audio)return <><audio ref={media} aria-label={asset.name} src={asset.url} autoPlay={shouldPlay} loop={e.loop??false} muted={!(e.sound??true)||mutedFallback} preload={shouldPlay?"auto":"metadata"} onError={()=>setFailed(true)}/>{notice}</>;
 return <img src={asset.url} alt={asset.name} className={className} style={style}/>;
}
