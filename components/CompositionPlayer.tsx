"use client";

import { useEffect, useRef, useState } from "react";
import { AssetComposition, CompositionClip, OverlayResult, ProjectAsset } from "../lib/project";

import CompositionEffect from "./CompositionEffect";

export const defaultOverlayResult: OverlayResult = {
  x: 0, y: 0, width: 100, height: 100,
  entrance: "fade", exit: "fade", entranceSeconds: .3, exitSeconds: .3, layer: 10,
};

export default function CompositionPlayer({ composition, assets, startedAt, placement = defaultOverlayResult, onEnd, silent = false }: {
  composition: AssetComposition; assets: ProjectAsset[]; startedAt: number;
  placement?: OverlayResult; onEnd: () => void;
  /** The published overlay renders compositions silently (Jessica,
   *  2026-12-29): every sound plays through the game's audio page,
   *  so a silent player keeps every clip muted and never unmutes.
   *  Other surfaces leave this off and keep the sound. */
  silent?: boolean;
}) {
  const [time, setTime] = useState(0);
  const media = useRef<Record<string, HTMLMediaElement | null>>({});
  useEffect(() => {
    const tick = () => setTime(Math.max(0, (Date.now() - startedAt) / 1000));
    tick(); const timer = window.setInterval(tick, 50);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  useEffect(() => { if (time >= composition.duration) onEnd(); }, [time, composition.duration, onEnd]);
  useEffect(() => {
    for (const clip of composition.clips) {
      const element = media.current[clip.id]; if (!element) continue;
      const active = time >= clip.start && time < clip.start + clip.duration;
      if (!active) { element.pause(); continue; }
      const progress = (time - clip.start) * (clip.playbackRate || 1);
      const duration = Number.isFinite(element.duration) ? element.duration : 0;
      const offset = (clip.trimStart || 0) + (clip.loop && duration > 0 ? progress % Math.max(.1, duration - (clip.trimStart || 0)) : progress);
      if (Math.abs(element.currentTime - offset) > .3) { try { element.currentTime = offset; } catch {} }
      const fadeIn = clip.fadeIn ? Math.min(1, (time - clip.start) / clip.fadeIn) : 1;
      const fadeOut = clip.fadeOut ? Math.min(1, (clip.start + clip.duration - time) / clip.fadeOut) : 1;
      element.volume = Math.max(0, Math.min(1, (clip.volume ?? 1) * fadeIn * fadeOut));
      element.playbackRate = clip.playbackRate || 1;
      if (silent) element.muted = true;
      // A video clip that tries to autoplay with sound is blocked
      // with no gesture, and the swallowed rejection left it paused
      // on a black frame while the composition timer ran on — the
      // Game Start countdown played but its numbers were never seen
      // (re-test, 2026-12-17). Muted autoplay is always allowed, so
      // a blocked video falls back to muted: the audience still sees
      // the visuals. Audio-only tracks gain nothing from muting
      // (muted audio is silence too), so only video clips fall back.
      if (element.paused) void element.play().catch(() => { if (clip.track === 'video') { element.muted = true; void element.play().catch(() => {}); } });
      // Sound back without a fresh gesture (Jessica, 2026-12-20): a
      // clip that fell back to muted when its autoplay was blocked
      // must come back with sound the moment the browser allows it —
      // the host pressed Play Opener on the dashboard (a different
      // document), so no gesture ever reaches this overlay, and the
      // opener would stay muted for the whole show. Chrome pauses a
      // video unmuted without activation, so the restore only ever
      // attempts while the document has live user activation
      // (navigator.userActivation.isActive) — a gesture on the
      // overlay a moment ago, or a browser source that allows
      // autoplay with sound. Without activation it stays muted and
      // the visuals play on; a failed attempt re-mutes at once.
      if (!silent && element.muted && typeof navigator !== 'undefined' && (navigator as unknown as { userActivation?: { isActive?: boolean } }).userActivation?.isActive) {
        element.muted = false;
        void element.play().catch(() => { element.muted = true; void element.play().catch(() => {}); });
      }
    }
  }, [time, composition, silent]);
  // Sound on the overlay (Jessica, 2026-12-20): a video clip that
  // fell back to muted when its autoplay with sound was blocked
  // must come back with sound the moment anyone gestures on the
  // overlay document — the host clicking the overlay tab, or
  // through OBS Interact — the way OverlayAsset, MediaRun and the
  // sound board already do. Without this the opening sequence and
  // the drop video play muted for the whole show: the fallback
  // muted them, and nothing ever unmuted them. No "Enable audio"
  // button — the overlay shows only what the user put on it — any
  // gesture on the document itself enables sound at once, with no
  // visible UI. Audio tracks retry play here too: a blocked audio
  // clip stays paused until a gesture, and this is the gesture.
  useEffect(() => {
    if (silent) return;
    const enableAudio = () => {
      for (const clip of composition.clips) {
        const element = media.current[clip.id]; if (!element) continue;
        element.muted = false;
        if (element.paused) void element.play().catch(() => {});
      }
    };
    window.addEventListener("pointerdown", enableAudio);
    window.addEventListener("keydown", enableAudio);
    return () => { window.removeEventListener("pointerdown", enableAudio); window.removeEventListener("keydown", enableAudio); };
  }, [composition, silent]);
  const source = (clip: CompositionClip) => assets.find(a => a.storageKey && a.storageKey === clip.storageKey)?.url || clip.url;
  const remaining = Math.max(0, composition.duration - time);
  const enter = Math.min(1, time / Math.max(.01, placement.entranceSeconds));
  const leave = Math.min(1, remaining / Math.max(.01, placement.exitSeconds));
  const entering = time < placement.entranceSeconds;
  const exiting = remaining < placement.exitSeconds;
  const mode = exiting ? placement.exit : entering ? placement.entrance : "none";
  const progress = exiting ? leave : enter;
  return <div className="composition-player" aria-label={composition.name} style={{ left: `${placement.x}%`, top: `${placement.y}%`, width: `${placement.width}%`, height: `${placement.height}%`, zIndex: placement.layer, opacity: mode === "fade" ? progress : 1, transform: mode === "zoom" ? `scale(${.6 + .4 * progress})` : mode === "slide" ? `translateY(${(1 - progress) * 100}%)` : undefined }}>
    {composition.clips.map(clip => {
      const url = source(clip); const active = time >= clip.start && time < clip.start + clip.duration;
      if (["voice", "music", "sfx"].includes(clip.track)) return url ? <audio key={clip.id} ref={el => { media.current[clip.id] = el; }} src={url} preload="auto" /> : null;
      if (clip.track === "video") return url ? <video key={clip.id} ref={el => { media.current[clip.id] = el; }} src={url} preload="auto" playsInline style={{ display: active ? "block" : "none" }} /> : null;
      if (!active) return null;
      if (clip.track === "visual") return url ? <img key={clip.id} src={url} alt={clip.assetName} /> : null;
      if (clip.track === "text") return <strong key={clip.id}>{clip.text}</strong>;
      if (clip.track === "effect") return <CompositionEffect key={clip.id} name={clip.effect || "Confetti"} time={time-clip.start} opacity={Math.max(0,Math.min(1,clip.fadeIn?(time-clip.start)/clip.fadeIn:1,clip.fadeOut?(clip.start+clip.duration-time)/clip.fadeOut:1))}/>;
      return null;
    })}
  </div>;
}
