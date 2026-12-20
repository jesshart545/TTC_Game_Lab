"use client";
import {useState} from 'react';
import type {YouTubePlacement,YouTubeSticker,YouTubeVideo} from '../lib/youtube';
import {YOUTUBE_BOW_STICKER_ART,YOUTUBE_FRAME_ART,defaultYoutubeSticker,safeYoutubeSticker} from '../lib/youtube';
import YouTubePlacementEditor from './YouTubePlacementEditor';

export default function YouTubePlacementPreview({video,placement,onChange,sticker,onStickerChange}:{video:YouTubeVideo;placement:YouTubePlacement;onChange:(value:YouTubePlacement)=>void;sticker?:YouTubeSticker|null;onStickerChange?:(value:YouTubeSticker)=>void}){
 const [dragPreview,setDragPreview]=useState<YouTubePlacement|null>(null);
 const [stickerDrag,setStickerDrag]=useState<YouTubeSticker|null>(null);
 const shown=dragPreview||placement;
 const bow=sticker===null?null:safeYoutubeSticker(sticker??defaultYoutubeSticker);
 const bowShown=stickerDrag||bow;
 return <section className="youtube-placement-preview" aria-label="Private video placement preview">
  <h4>Place your video before showing it</h4>
  <p>Click the video or the bow to select it, then drag it to move it or drag a handle on its edge to resize it. This preview stays private.</p>
  <div className="youtube-placement-canvas" aria-label="1920 by 1080 overlay layout">
   <span className="youtube-placement-canvas-label">Overlay · 1920 × 1080</span>
   <img src={YOUTUBE_FRAME_ART} alt="" aria-hidden="true" className="youtube-frame-art"/>
   <div className="youtube-placement-thumbnail" style={{left:shown.x+'%',top:shown.y+'%',width:shown.width+'%',height:shown.height+'%'}}>
    <img src={video.thumbnail||`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt={video.title}/>
    {bowShown&&<img src={YOUTUBE_BOW_STICKER_ART} alt="Gift bow sticker covering the video title" className="youtube-bow-sticker" style={{left:bowShown.x+'%',top:bowShown.y+'%',width:bowShown.width+'%',height:bowShown.height+'%'}}/>}
    {bow&&onStickerChange&&<YouTubePlacementEditor placement={bow} onChange={onStickerChange} onPreviewChange={setStickerDrag} normalize={safeYoutubeSticker} label="Bow sticker" defaultSelected={false}/>}
   </div>
   <YouTubePlacementEditor placement={placement} onChange={onChange} onPreviewChange={setDragPreview}/>
  </div>
  <p className="youtube-placement-dimensions">Position: {Math.round(shown.x*19.2)} px from left, {Math.round(shown.y*10.8)} px from top · Size: {Math.round(shown.width*19.2)} × {Math.round(shown.height*10.8)} px</p>
  {bow&&<p className="youtube-sticker-note">Bow sticker: click it to select it, drag it to cover the video title, drag a handle on its edge to resize it. It goes to the overlay with the clip, on top of the video — the clip never shows without it.</p>}
  <small>Placement applies the next time you press Play on overlay. You can adjust it again at any time before showing another clip.</small>
 </section>;
}
