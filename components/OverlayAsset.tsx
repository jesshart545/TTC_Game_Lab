"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectAsset } from "../lib/project";
export function overlayAssetStyle(asset: ProjectAsset, background=false): CSSProperties {
 const e=asset.edits || {}, placement=e.placement;
 return { ...(background ? {position:"absolute",left:0,top:0,width:"100%",height:"100%",pointerEvents:"none"} : {}), objectFit:e.fit || "contain", ...(placement ? {position:"absolute",left:placement.x+"%",top:placement.y+"%",width:placement.width+"%",height:placement.height+"%",maxWidth:"none",maxHeight:"none",right:"auto",bottom:"auto"} : {}), transform:`translate(${e.offsetX||0}px,${e.offsetY||0}px) scale(${e.zoom||1}) rotate(${e.rotation||0}deg) scaleX(${e.flipX?-1:1}) scaleY(${e.flipY?-1:1})`,opacity:e.opacity??1,filter:`brightness(${e.brightness??100}%) contrast(${e.contrast??100}%) saturate(${e.saturation??100}%) blur(${e.blur??0}px)` };
}
export default function OverlayAsset({asset,background=false,className,playing=false,onFailure}:{asset:ProjectAsset;background?:boolean;className?:string;playing?:boolean;onFailure?:(failure:{assetName:string;kind:string})=>void}) {
 // Muted fallback: when autoplay with sound is blocked, the video
 // sits paused on a black frame — the Game Start countdown played
 // but its numbers were never seen (re-test, 2026-12-17), because
 // OverlayAsset set sound on and play() was rejected with no
 // fallback. Muted autoplay is always allowed, so the fallback
 // plays the VISUALS (the countdown numbers) muted instead of
 // nothing.
 //
 // Dashboard-first failure alerts (Jessica, 2026-12-17 20:45 CST):
 // a failure must alert the host on the DASHBOARD, never the
 // audience — and must NOT be pushed to the overlay (2026-12-17
 // 20:46 CST), because that does nothing to solve the problem. So
 // this component renders NO failure UI here: no Enable audio
 // button (the overlay is strictly visual-only — no clickable
 // elements), no error text. When the media will not load, the
 // overlay simply shows the animated background underneath, and
 // the failure is reported through onFailure so the DASHBOARD
 // banner tells the host what failed and what to do.
 const failureRef=useRef(onFailure);failureRef.current=onFailure;
 const reportedRef=useRef("");
 const [mutedFallback,setMutedFallback]=useState(false);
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
  if(lastUrl.current!==asset.url){lastUrl.current=asset.url;setMutedFallback(false);reportedRef.current="";}
  element.volume=Math.max(0,Math.min(100,e.volume??80))/100;
  element.muted=!(e.sound??true)||mutedFallback;
  if(shouldPlay){
   void element.play().then(()=>{}).catch(()=>{
     // Autoplay with sound was blocked: fall back to muted so the
     // audience still sees the visuals, instead of a black frame.
     if(mutedFallback)return;
     setMutedFallback(true);
   });
  }else{
   element.pause();
   try{element.currentTime=0;}catch{}
  }
 },[e.volume,e.sound,asset.url,shouldPlay,mutedFallback]);
 const reportFailure=()=>{if(reportedRef.current===(asset.url||""))return;reportedRef.current=asset.url||"";failureRef.current?.({assetName:asset.name||"Unnamed media",kind:video?"video":audio?"audio":"image"});};
 const style=overlayAssetStyle(asset,background);
 if(video)return <video ref={media} aria-label={asset.name} src={asset.url} className={className} style={style} autoPlay={shouldPlay} playsInline loop={e.loop??background} muted={!(e.sound??true)||mutedFallback} preload={shouldPlay?"auto":"metadata"} onError={reportFailure}/>;
 if(audio)return <audio ref={media} aria-label={asset.name} src={asset.url} autoPlay={shouldPlay} loop={e.loop??false} muted={!(e.sound??true)||mutedFallback} preload={shouldPlay?"auto":"metadata"} onError={reportFailure}/>;
 return <img src={asset.url} alt={asset.name} className={className} style={style} onError={reportFailure}/>;
}
