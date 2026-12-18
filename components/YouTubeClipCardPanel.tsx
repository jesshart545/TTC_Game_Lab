"use client";
import { useEffect, useRef, useState } from "react";
import {
  YOUTUBE_CLIP_CARD_ID,
  clipCardRuntime, clipCardNextAction,
  defaultYoutubeClipCard,
  clipCardBoxToPlacement, clipCardPlacementToBox,
} from "../lib/youtube";
import type { YouTubeClipCard, YouTubeClipCurrent, YouTubePlacement, YouTubeState, YouTubeVideo } from "../lib/youtube";
import YouTubeClipCardView from "./YouTubeClipCardView";
import YouTubePlacementEditor from "./YouTubePlacementEditor";
import "./youtube.css";

/** The reusable YouTube Clip Card panel (Jessica, 2026-12-18).
 *
 *  One permanent card/template. The card (frame, video-frame box, red
 *  bow sticker, button) stays the same between rounds; only the
 *  current clip — the YouTube video and its adjustments — is replaced.
 *  The host searches and selects a video in the YouTube panel above,
 *  then stages it here: the preview shows the complete card, the
 *  video is fitted inside the frame, the bow is placed over the
 *  title, and the card is staged to the overlay backstage (invisible)
 *  until the card button displays it.
 *
 *  The card button is permanently tied to the card id. It runs a
 *  three-press cycle driven by the LIVE card state (so it survives
 *  reloads and new tabs): display the staged card paused, play the
 *  displayed card, hide the card and restore the event content.
 *  The wire actions are prepare (stage backstage), display, resume
 *  (play — the existing action for playing a paused clip), and hide.
 *
 *  Permanent card changes (video-frame box, bow position/size) are
 *  reported through onCardChange so the builder saves them with the
 *  project; the current clip is staged per round and travels whole
 *  with the prepare command. */
export default function YouTubeClipCardPanel({ card: initialCard, placement, selected, region, connected, liveState, feedback, sendCommand, onCardChange }: {
  card?: YouTubeClipCard;
  placement: YouTubePlacement;
  selected: YouTubeVideo | null;
  region: string;
  connected: boolean;
  liveState: YouTubeState | null;
  feedback: { playbackId: string; status: string; errorCode?: number } | null;
  sendCommand: (body: Record<string, unknown>) => Promise<YouTubeState>;
  onCardChange?: (card: YouTubeClipCard) => void;
}) {
  const [card, setCard] = useState<YouTubeClipCard>(() => initialCard ?? defaultYoutubeClipCard(placement));
  const [busy, setBusy] = useState(false);
  const [cardError, setCardError] = useState("");
  const [frameDrag, setFrameDrag] = useState<YouTubeClipCard["permanentCard"]["videoFrame"] | null>(null);
  const [stickerDrag, setStickerDrag] = useState<YouTubeClipCard["permanentCard"]["sticker"] | null>(null);
  const lastCardAction = useRef<"prepare" | "display" | "play" | "hide" | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  // A newly selected video replaces only the current clip — with the
  // card's defaults for that video — and leaves the permanent card
  // (frame, video frame, bow, button) exactly as it is. Selecting
  // the video that is already the current clip keeps its adjustments.
  useEffect(() => {
    if (!selected) return;
    if (selectedIdRef.current === selected.id) return;
    selectedIdRef.current = selected.id;
    setCard(prev => prev.currentClip?.videoId === selected.id ? prev : {
      ...prev,
      currentClip: { videoId: selected.id, title: selected.title, startSeconds: 0, durationSeconds: 30, fit: "cover", scale: 1, offsetX: 0, offsetY: 0, volume: 50, muted: true },
    });
  }, [selected?.id]);

  const clip = card.currentClip;
  const frame = frameDrag ?? card.permanentCard.videoFrame;
  const sticker = stickerDrag ?? card.permanentCard.sticker;
  const shownCard: YouTubeClipCard = { ...card, permanentCard: { ...card.permanentCard, videoFrame: frame, sticker } };

  function updateClip(patch: Partial<YouTubeClipCurrent>) {
    if (!clip) return;
    setCard({ ...card, currentClip: { ...clip, ...patch } });
  }
  function updatePermanent(patch: Partial<YouTubeClipCard["permanentCard"]>) {
    const next = { ...card, permanentCard: { ...card.permanentCard, ...patch } };
    setCard(next);
    onCardChange?.(next);
  }
  function updateVideoFrame(box: YouTubeClipCard["permanentCard"]["videoFrame"]) {
    updatePermanent({ videoFrame: box });
  }
  function updateSticker(box: { x: number; y: number; width: number; height: number }) {
    updatePermanent({ sticker: { ...card.permanentCard.sticker, ...box } });
  }

  const runtime = clipCardRuntime(liveState);
  const nextAction = clipCardNextAction(runtime);
  const feedbackStatus = liveState && feedback?.playbackId === liveState.playbackId ? feedback.status : "";
  const playerFailed = feedbackStatus === "error" || feedbackStatus === "timeout";

  function statusText(): string {
    if (!connected) return "Overlay disconnected.";
    if (cardError) {
      if (/embed/i.test(cardError)) return "Video cannot be embedded.";
      if (/unavailable/i.test(cardError)) return "Video unavailable.";
      if (/valid/i.test(cardError)) return "Invalid YouTube video.";
      if (/not ready/i.test(cardError)) return "Card is not ready.";
      return cardError;
    }
    if (playerFailed) return "Player failed to load.";
    if (busy) return "Card being prepared.";
    if (runtime === "playing") return "Video playing.";
    if (runtime === "displayed" || runtime === "held") return "Card displayed and paused.";
    if (runtime === "staged") return lastCardAction.current === "hide" ? "Card hidden." : "Card ready.";
    if (clip) return "Video selected.";
    return "No video selected.";
  }

  async function stage() {
    if (!clip || busy) return;
    setBusy(true); setCardError("");
    try {
      await sendCommand({ action: "prepare", card: { ...card, currentClip: clip }, region });
      lastCardAction.current = "prepare";
    } catch (e) { setCardError(e instanceof Error ? e.message : "Could not stage the Clip Card."); }
    finally { setBusy(false); }
  }
  async function cycle() {
    if (!nextAction || busy) return;
    setBusy(true); setCardError("");
    try {
      // "play" is the spec's name for the step; on the wire it is the
      // existing resume action — it plays the prepared, paused clip
      // in place instead of rebuilding it.
      if (nextAction === "display") await sendCommand({ action: "display", cardId: YOUTUBE_CLIP_CARD_ID, region });
      else if (nextAction === "play") await sendCommand({ action: "resume" });
      else await sendCommand({ action: "hide", cardId: YOUTUBE_CLIP_CARD_ID, region });
      lastCardAction.current = nextAction;
    } catch (e) { setCardError(e instanceof Error ? e.message : "Could not run the Clip Card."); }
    finally { setBusy(false); }
  }

  const cycleLabel = nextAction === "display" ? "Show Clip Card" : nextAction === "play" ? "Play Clip" : nextAction === "hide" ? "Hide Clip Card" : "Show Clip Card";
  const nudge = (dx: number, dy: number) => { if (clip) updateClip({ offsetX: clip.offsetX + dx, offsetY: clip.offsetY + dy }); };
  const bowNudge = (dx: number, dy: number) => updateSticker({ x: sticker.x + dx, y: sticker.y + dy, width: sticker.width, height: sticker.height });

  return <section className="youtube-clip-card-panel" aria-label="YouTube Clip Card">
    <h4>YouTube Clip Card</h4>
    <p>One reusable card. The frame, video frame, bow sticker and button stay the same between rounds — only the video changes. Stage the card to prepare it backstage, then use the card button: show it paused, play it, hide it and bring the event back.</p>
    <YouTubeClipCardView
      card={shownCard}
      video={clip
        ? <img src={selected?.thumbnail || `https://i.ytimg.com/vi/${clip.videoId}/hqdefault.jpg`} alt={clip.title} style={{ width: "100%", height: "100%", objectFit: "fill", display: "block" }} />
        : <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", color: "white", background: "#101827" }}>Choose a video above to stage the card.</span>}
      videoBoxEditor={<YouTubePlacementEditor placement={clipCardBoxToPlacement(frame)} onChange={p => updateVideoFrame(clipCardPlacementToBox(p, card.permanentCard.videoFrame))} onPreviewChange={p => setFrameDrag(p ? clipCardPlacementToBox(p, card.permanentCard.videoFrame) : null)} normalize={p => clipCardBoxToPlacement(clipCardPlacementToBox(p, card.permanentCard.videoFrame))} label="Video frame" showSizeOptions={false} />}
      stickerEditor={<YouTubePlacementEditor placement={clipCardBoxToPlacement(sticker)} onChange={p => updateSticker(clipCardPlacementToBox(p, card.permanentCard.sticker))} onPreviewChange={p => setStickerDrag(p ? { ...card.permanentCard.sticker, ...clipCardPlacementToBox(p, card.permanentCard.sticker) } : null)} normalize={p => clipCardBoxToPlacement(clipCardPlacementToBox(p, card.permanentCard.sticker))} label="Bow sticker" showSizeOptions={false} />}
    />
    <p><small>Drag the video frame to move it, drag its ↘ corner to resize it. Drag the bow sticker to cover the video title, drag its ↘ corner to resize it. The bow always stays on top of the video.</small></p>
    <div className="youtube-clip-settings">
      <label>Fit<select value={clip?.fit ?? "cover"} disabled={!clip} onChange={e => updateClip({ fit: e.target.value === "contain" ? "contain" : "cover" })}><option value="cover">Cover — fill the frame, crop the rest</option><option value="contain">Contain — fit the whole video inside</option></select></label>
      <label>Zoom<input type="range" min={0.5} max={3} step={0.05} value={clip?.scale ?? 1} disabled={!clip} onChange={e => updateClip({ scale: Number(e.target.value) })} />{Math.round((clip?.scale ?? 1) * 100)}%</label>
      <span>Move video<button type="button" disabled={!clip} onClick={() => nudge(-10, 0)}>←</button><button type="button" disabled={!clip} onClick={() => nudge(10, 0)}>→</button><button type="button" disabled={!clip} onClick={() => nudge(0, -10)}>↑</button><button type="button" disabled={!clip} onClick={() => nudge(0, 10)}>↓</button></span>
      <label>Horizontal offset<input type="number" value={clip?.offsetX ?? 0} disabled={!clip} onChange={e => updateClip({ offsetX: Number(e.target.value) || 0 })} /></label>
      <label>Vertical offset<input type="number" value={clip?.offsetY ?? 0} disabled={!clip} onChange={e => updateClip({ offsetY: Number(e.target.value) || 0 })} /></label>
    </div>
    <div className="youtube-clip-settings">
      <label>Start (seconds)<input type="number" min={0} value={clip?.startSeconds ?? 0} disabled={!clip} onChange={e => updateClip({ startSeconds: Math.max(0, Number(e.target.value) || 0) })} /></label>
      <label>Duration (seconds)<input type="number" min={1} value={clip?.durationSeconds ?? 30} disabled={!clip} onChange={e => updateClip({ durationSeconds: Math.max(1, Number(e.target.value) || 30) })} /></label>
      <label>Volume<input type="range" min={0} max={100} value={clip?.volume ?? 50} disabled={!clip} onChange={e => updateClip({ volume: Number(e.target.value) })} />{clip?.volume ?? 50}%</label>
      <label><input type="checkbox" checked={clip?.muted ?? true} disabled={!clip} onChange={e => updateClip({ muted: e.target.checked })} /> Muted</label>
    </div>
    <div className="youtube-clip-settings">
      <span>Move bow<button type="button" onClick={() => bowNudge(-10, 0)}>←</button><button type="button" onClick={() => bowNudge(10, 0)}>→</button><button type="button" onClick={() => bowNudge(0, -10)}>↑</button><button type="button" onClick={() => bowNudge(0, 10)}>↓</button></span>
      <label>Bow width (px)<input type="number" min={5} value={sticker.width} onChange={e => updateSticker({ x: sticker.x, y: sticker.y, width: Math.max(5, Number(e.target.value) || sticker.width), height: sticker.height })} /></label>
      <label>Bow height (px)<input type="number" min={5} value={sticker.height} onChange={e => updateSticker({ x: sticker.x, y: sticker.y, width: sticker.width, height: Math.max(5, Number(e.target.value) || sticker.height) })} /></label>
    </div>
    <div className="youtube-player-controls" aria-label="Clip Card controls">
      <button type="button" disabled={busy || !connected || !clip} onClick={() => void stage()}>Stage Clip Card</button>
      <button type="button" id={card.permanentCard.buttonId} disabled={busy || !connected || !nextAction} onClick={() => void cycle()}>{cycleLabel}</button>
    </div>
    <p role="status">{statusText()}</p>
    {cardError && <p role="alert">{cardError}</p>}
  </section>;
}
