"use client";
import type { ReactNode } from "react";
import { YOUTUBE_BOW_STICKER_ART, YOUTUBE_CLIP_CARD_HEIGHT, YOUTUBE_CLIP_CARD_WIDTH, YOUTUBE_FRAME_ART, clipVideoRect } from "../lib/youtube";
import type { YouTubeClipCard } from "../lib/youtube";

/** The reusable YouTube Clip Card, rendered in its fixed 1280x720
 *  coordinate space. Every position is stored in card px and rendered
 *  as % of the card box, so the card scales uniformly to any 16:9
 *  display — the dashboard preview and the 1920x1080 overlay — with
 *  nothing recalculated or repositioned on the live transition.
 *  Layer order is always: frame, then video, then the red bow sticker
 *  (z-index above the video, never inside the player). The same
 *  component renders the dashboard preview and the live overlay, so
 *  what the host stages is exactly what the audience sees. */
export default function YouTubeClipCardView({ card, video, videoBoxEditor, stickerEditor }: {
  card: YouTubeClipCard;
  /** The video content — a thumbnail image on the dashboard, the live
   *  player root on the overlay. It fills the fitted video rect. */
  video: ReactNode;
  /** Dashboard-only drag/resize editor for the video-frame box. */
  videoBoxEditor?: ReactNode;
  /** Dashboard-only drag/resize editor for the bow sticker. */
  stickerEditor?: ReactNode;
}) {
  const frame = card.permanentCard.videoFrame;
  const sticker = card.permanentCard.sticker;
  const clip = card.currentClip;
  const rect = clip
    ? clipVideoRect(frame, clip.fit, clip.scale, clip.offsetX, clip.offsetY)
    : { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
  const pct = (px: number, total: number) => (px / total * 100) + "%";
  return <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", overflow: "hidden", background: "#000" }} aria-label="YouTube Clip Card">
    <img src={YOUTUBE_FRAME_ART} alt="" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", pointerEvents: "none" }} />
    <div style={{ position: "absolute", left: pct(frame.x, YOUTUBE_CLIP_CARD_WIDTH), top: pct(frame.y, YOUTUBE_CLIP_CARD_HEIGHT), width: pct(frame.width, YOUTUBE_CLIP_CARD_WIDTH), height: pct(frame.height, YOUTUBE_CLIP_CARD_HEIGHT), overflow: "hidden", background: "#000" }}>
      <div style={{ position: "absolute", left: ((rect.x - frame.x) / frame.width * 100) + "%", top: ((rect.y - frame.y) / frame.height * 100) + "%", width: (rect.width / frame.width * 100) + "%", height: (rect.height / frame.height * 100) + "%" }}>
        {video}
      </div>
    </div>
    {videoBoxEditor}
    {sticker.visible && <img src={YOUTUBE_BOW_STICKER_ART} alt="Gift bow sticker covering the video title" style={{ position: "absolute", left: pct(sticker.x, YOUTUBE_CLIP_CARD_WIDTH), top: pct(sticker.y, YOUTUBE_CLIP_CARD_HEIGHT), width: pct(sticker.width, YOUTUBE_CLIP_CARD_WIDTH), height: pct(sticker.height, YOUTUBE_CLIP_CARD_HEIGHT), zIndex: sticker.zIndex, pointerEvents: "none" }} />}
    {stickerEditor}
  </div>;
}
