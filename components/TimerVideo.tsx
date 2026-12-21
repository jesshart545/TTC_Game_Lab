"use client";
import { useEffect, useRef } from "react";
import type { TimerVideoTarget } from "../lib/timer-controls";

export type TimerVideoProps = {
  src: string;
  target: TimerVideoTarget;
  running: boolean;
  remaining: number;
  seconds: number;
  at: number;
  fit: "fill" | "contain";
  style?: React.CSSProperties;
};

/** The timer video (Jessica, 2026-12-20): the LED countdown video
 *  for the host's chosen value, played in the timer's spot on the
 *  card that is up — the dynamite spot on the question card, or the
 *  little timer screen on the clip card. Start plays it, Pause
 *  pauses it, Start again resumes it from the paused frame; a fresh
 *  start (or a restart after zero) rewinds to the full value.
 *  Flipping the Question/Clip toggle mid-run moves the video to the
 *  other spot at the SAME remaining time: the video seeks to the
 *  countdown position that matches the remaining time, instead of
 *  restarting. The videos carry no audio track, so they are muted —
 *  muting a trackless video changes nothing audible, and it keeps
 *  autoplay reliable on the overlay. The video is a display layer
 *  only: it never takes input, and the overlay stays visual-only. */
export default function TimerVideo({ src, target, running, remaining, seconds, at, fit, style }: TimerVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const prevSrc = useRef(src);
  const pendingSeek = useRef<number | null>(null);
  const applySeek = (el: HTMLVideoElement, position: number) => {
    // A seek before the metadata loads is dropped by the browser,
    // so hold it and apply it again when the metadata arrives.
    if (!Number.isFinite(el.duration) || el.duration <= 0) { pendingSeek.current = position; return; }
    pendingSeek.current = null;
    try { el.currentTime = Math.max(0, Math.min(el.duration, position)); } catch {}
  };
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (!running) {
      // A reset timer shows its full value (Jessica, 2026-12-21): when
      // the state says the countdown is at its chosen value — the clip
      // card was hidden and re-shown, or a new value was picked — the
      // video rewinds to the full-value frame instead of holding a
      // stale partway frame from an earlier run. A mid-run pause keeps
      // its frame: remaining is below the full value then, so no seek,
      // and Start resumes from the paused frame.
      if (remaining >= seconds - 0.5 && Math.abs(el.currentTime) > 0.5) applySeek(el, 0);
      el.pause(); return;
    }
    const fresh = remaining >= seconds - 0.5;
    const srcChanged = prevSrc.current !== src;
    prevSrc.current = src;
    if (fresh) applySeek(el, 0);
    else if (srcChanged) applySeek(el, Math.max(0, seconds - remaining));
    void el.play().catch(() => {});
  }, [running, at, src, remaining, seconds]);
  return <video
    ref={ref}
    src={src}
    muted
    playsInline
    preload="auto"
    aria-label={`Timer video on the ${target === 'clip' ? 'clip card' : 'question card'}, ${seconds} seconds`}
    onLoadedMetadata={() => { const el = ref.current; if (el && pendingSeek.current != null) applySeek(el, pendingSeek.current); }}
    style={{ display: "block", width: "100%", height: "100%", objectFit: fit, background: "#000", pointerEvents: "none", ...style }}
  />;
}
