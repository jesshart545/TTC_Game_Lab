"use client";
import { useEffect, useRef, useState } from "react";
import { formatYoutubeDuration, youtubePosition, YOUTUBE_BOW_STICKER_ART, YOUTUBE_FRAME_ART, defaultYoutubeSticker, safeYoutubeSticker } from "../lib/youtube";
import type { YouTubeState } from "../lib/youtube";
import YouTubeClipCardView, { type ClipCardTimerVideo } from "./YouTubeClipCardView";

type Player = { destroy(): void; playVideo(): void; pauseVideo(): void; stopVideo(): void; mute(): void; unMute(): void; isMuted(): boolean; setVolume(n: number): void; getCurrentTime(): number; getPlayerState(): number; seekTo(n: number, allow: boolean): void; loadVideoById(options: Record<string, unknown>): void; cueVideoById(options: Record<string, unknown>): void };
export type PrivatePlaybackControls = { play(volume:number):void; pause():void };
type PlayerWindow = Window & { YT?: { Player: new (element: HTMLElement, options: Record<string, unknown>) => Player } };
let apiPromise: Promise<void> | null = null;
function loadPlayerApi() {
  if ((window as PlayerWindow).YT?.Player) return Promise.resolve();
  if (!apiPromise) apiPromise = new Promise<void>((resolve, reject) => {
    let script = document.getElementById("ttc-youtube-api") as HTMLScriptElement | null;
    if (!script) { script = document.createElement("script"); script.id = "ttc-youtube-api"; script.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(script); }
    const started = Date.now();
    const timer = window.setInterval(() => {
      if ((window as PlayerWindow).YT?.Player) { clearInterval(timer); resolve(); }
      else if (Date.now()-started > 20000) { clearInterval(timer); apiPromise = null; reject(new Error("YouTube player did not load.")); }
    }, 100);
  });
  return apiPromise;
}
export default function YouTubeOverlayPlayer({ state, slug, onStatus, monitor = false, interactive = false, onPrivateControls, timerVideo, forceMuted = false }: { state: YouTubeState | null; slug?: string; monitor?: boolean; interactive?: boolean; onPrivateControls?: (controls:PrivatePlaybackControls|null)=>void; onStatus?: (feedback: {playbackId:string;status:string;position:number;errorCode?:number}) => void; /** The timer video for the clip card's timer screen — passed by the page from the runtime; rendered only when the host's toggle is Clip. */ timerVideo?: ClipCardTimerVideo | null; /** The published overlay is silent by design (Jessica, 2026-12-29): every sound plays through the game's audio page instead, so the overlay's player is force-muted — it starts muted, stays muted, and no gesture or dashboard unmute request can unmute it. Other surfaces (the audio page, the dashboard monitor) leave this off and keep the sound. */ forceMuted?: boolean }) {
  const root = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null);
  const latest = useRef(state); latest.current = state;
  const privateCallback = useRef(onPrivateControls); privateCallback.current = onPrivateControls;
  const forceMutedRef = useRef(forceMuted); forceMutedRef.current = forceMuted;
  const statusCallback = useRef(onStatus); statusCallback.current = onStatus;
  const [ready, setReady] = useState(false), [hidden, setHidden] = useState(false), [error, setError] = useState("");
  const soundMuted = useRef(true), autoplayBlocked = useRef(false), failed = useRef(false);
  // A Clip Card whose configured duration has elapsed and is holding
  // paused on the overlay: reported once, so the hold does not spam
  // the dashboard with a "paused" report every 200 ms.
  const durationHeld = useRef(false);
  // A host "Enable audio" request the player has already acted on, and
  // the moment of the last server-requested unmute attempt (see below).
  const lastUnmuteRequest = useRef(0), unmuteHealAt = useRef(0);
  // A Clip Card stays mounted (and its player stays loaded) while it
  // is displayed, even once its position reaches its end — the card
  // holds paused until the host hides it. A backstage card is active
  // too: its player loads invisibly so the card is ready the moment
  // the host displays it. A plain clip keeps the old rule (it ends
  // and clears once its position reaches its end).
  const isCard = Boolean(state?.card);
  const active = Boolean(state && state.action !== "stop" && (isCard || state.end === null || state.position < state.end));
  const playbackId = active ? state?.playbackId : undefined;
  const report = (status: string, errorCode?: number) => {
    const current = latest.current;
    if (!current) return;
    const position = Math.max(current.start, player.current?.getCurrentTime() ?? current.position);
    statusCallback.current?.({playbackId:current.playbackId,status,position,errorCode});
    if (!slug) return;
    void fetch("/api/live/" + encodeURIComponent(slug) + "/youtube", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playbackId: current.playbackId, status, position, errorCode }) }).catch(() => {});
  };
  useEffect(() => {
    if (!playbackId || !root.current) { player.current?.destroy(); player.current = null; setReady(false); return; }
    let cancelled = false;
    setReady(false); setHidden(false); setError(""); loadedId.current = ""; failed.current=false; autoplayBlocked.current=false; durationHeld.current=false;
    const waitingSince=Date.now();
    const readinessTimer=window.setInterval(()=>{
      if (Date.now()-waitingSince>=20000) {clearInterval(readinessTimer);if (!cancelled) report("stalled");}
    },1000);
    const element = document.createElement("div"); root.current.replaceChildren(element);
    void loadPlayerApi().then(() => {
      if (cancelled || failed.current) return;
      const api = (window as PlayerWindow).YT!;
      player.current = new api.Player(element, {
        width: "100%", height: "100%", videoId: latest.current?.videoId,
        // Autoplay with sound is blocked by the browser when the
        // overlay page itself has had no user gesture (the host's
        // clicks land on the dashboard, a different page) — so the
        // player tries with sound first when the host asked for it,
        // and if the browser blocks it, onAutoplayBlocked (below)
        // falls back to muted playback: the clip visibly plays either
        // way, never frozen at 0:00 (staging failure, 2026-12-17).
        // What the player NEVER does is unmute programmatically:
        // Chrome pauses a video that is unmuted without a user
        // gesture (developer.chrome.com/blog/autoplay-2/), so an
        // on-playing unmute would stop the clip it just started.
        // Sound on the broadcast overlay is therefore only possible
        // when the browser allows autoplay with sound for this site
        // (Media Engagement Index on the browser-source machine);
        // otherwise the clip plays muted, honestly reported.
        // A backstage Clip Card cues at its start instead of
        // autoplaying invisibly — it must still be at its start,
        // paused, when the host displays it. A card never takes the
        // native `end` playerVar: reaching its configured duration
        // pauses and holds the card visible (below), it never ends it.
        playerVars: { autoplay: latest.current?.backstage ? 0 : 1, mute: (forceMutedRef.current || latest.current?.startMuted === true) ? 1 : 0, start: latest.current?.position ?? 0, ...(latest.current?.end != null && !latest.current?.card ? {end:latest.current.end} : {}), playsinline: 1, controls: monitor || interactive ? 1 : 0, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => { clearInterval(readinessTimer);if (!cancelled && !failed.current) { setReady(true); if (monitor && player.current) {const p=player.current;privateCallback.current?.({play:(volume)=>{p.setVolume(volume);p.unMute();p.playVideo();},pause:()=>p.pauseVideo()});} } },
          onStateChange: (event: { data: number }) => {
            if (cancelled) return;
            if (failed.current) return;
            if (event.data === 1) { autoplayBlocked.current=false; // Never unmute here: unmuting a playing video without a
              // user gesture pauses it (Chrome autoplay policy), and
              // no gesture can ever reach the overlay document. Report
              // what is actually happening — playing, or playing-muted.
              soundMuted.current=player.current?.isMuted() ?? true;  report(soundMuted.current ? "playing-muted" : "playing"); }
            if (event.data === 3) report("buffering");
            if (event.data === 2) report("paused");
            if (event.data === 0) {
              // A Clip Card never ends: its configured duration pauses
              // and holds it (below), and a resume after a hold plays
              // to the video's natural end — the card still stays up,
              // paused, until the host hides it. A plain clip ends
              // and clears, as before.
              if (latest.current?.card) { if (!durationHeld.current) { durationHeld.current = true; report("paused"); } }
              else { if (!monitor) setHidden(true); report("ended"); }
            }
          },
          onAutoplayBlocked: () => { if (!cancelled && !failed.current) { autoplayBlocked.current=true; // The browser refused autoplay with sound — fall back
            // to muted playback at once, instead of leaving the clip
            // frozen at 0:00 (staging failure, 2026-12-17). Muted
            // autoplay is always allowed, so the clip visibly plays;
            // the dashboard is told honestly that it is muted.
            soundMuted.current=true; player.current?.mute(); player.current?.playVideo(); report("playing-muted"); } },
          onError: (event: {data:number}) => { clearInterval(readinessTimer);if (!cancelled) { failed.current=true; setHidden(!monitor); setError([100,101,150].includes(event.data) ? "YouTube does not allow this video to play here. Choose another video in the host dashboard." : "The YouTube player could not play this video. Check the browser playback settings or choose another video."); report("error",event.data); } },
        },
      });
    }).catch(() => { clearInterval(readinessTimer);if (!cancelled && !failed.current) { failed.current=true; setHidden(!monitor); setError("YouTube player could not load."); report("error"); } });
    return () => { cancelled = true; if(monitor)privateCallback.current?.(null); clearInterval(readinessTimer);player.current?.destroy(); player.current = null; };
  }, [playbackId]);
  // Sound on the overlay, path one (Jessica, 2026-12-17 20:18): a
  // real user gesture ON the overlay document itself — the host
  // clicking the overlay in a browser tab, or through OBS Interact.
  // That gesture IS activation, so unmuting under it is allowed and
  // the clip keeps playing, with sound. The listener adds no visible
  // UI: the overlay still shows only what the user put on it. It
  // never runs for the dashboard monitor, which has its own explicit
  // play-with-sound button under the host's dashboard click.
  useEffect(() => {
    if (monitor || forceMuted || !active || !ready) return;
    const enable = () => {
      const p = player.current;
      if (!p || !p.isMuted() || p.getPlayerState() !== 1) return;
      p.unMute(); p.setVolume(latest.current?.volume ?? 80); p.playVideo();
    };
    window.addEventListener("pointerdown", enable);
    window.addEventListener("keydown", enable);
    return () => { window.removeEventListener("pointerdown", enable); window.removeEventListener("keydown", enable); };
  }, [monitor, forceMuted, active, ready, playbackId]);
  const loadedId = useRef("");
  useEffect(() => {
    const p = player.current;
    if (!p || !ready || !state || !active) return;
    setHidden(false);
    p.setVolume(state.volume);
    if (forceMuted) { p.mute(); soundMuted.current = true; }
    if (loadedId.current !== state.playbackId) {
      loadedId.current = state.playbackId;
      // Start muted only when the host asked for muted: otherwise the
      // clip tries with sound, and a block is handled by
      // onAutoplayBlocked (mute + play). Never force mute here — and
      // never unmute anywhere on this path (see playerVars above).
      if (state.startMuted === true) { p.mute(); soundMuted.current = true; }
      if (state.action === "pause") p.pauseVideo(); else p.playVideo();
    } else if (state.action === "pause") { unmuteHealAt.current = 0; p.pauseVideo(); }
    else if (state.action === "resume" || state.action === "play") {
      durationHeld.current = false;
      // The timer never moves the clip (Jessica, 2026-12-21): a
      // re-run of this effect — a re-delivered state, a fresh `at`,
      // a parent re-render from a timer press — used to seek the
      // player back to the clip's STORED position on every run, so
      // pressing Start on the timer restarted the clip from its
      // beginning. The stored position is where the clip STARTED,
      // not where it is: it never tracks live playback. Seek only
      // when the player is genuinely behind where it should be (a
      // fresh start, or a stalled player catching up); when it is
      // already at or past the target, play from where it is.
      const target = youtubePosition(state), current = p.getCurrentTime();
      if (!Number.isFinite(current) || target - current > 2) p.seekTo(target, true);
      p.playVideo();
    }
    // Sound on the overlay, path two: the host pressed "Enable audio
    // on overlay" on the dashboard, which stamps the state with a
    // fresh unmuteRequestedAt. Try it — once per request, only while
    // the clip is actually playing (a paused clip is never resumed
    // by an unmute request). If Chrome refuses by pausing the clip
    // for unmuting without a gesture, the interval below restores
    // muted playback at once instead of leaving the show frozen.
    if (!forceMuted && state.unmuteRequestedAt && state.unmuteRequestedAt !== lastUnmuteRequest.current) {
      lastUnmuteRequest.current = state.unmuteRequestedAt;
      if (p.getPlayerState() === 1 && p.isMuted()) {
        p.unMute(); p.setVolume(state.volume); p.playVideo();
        unmuteHealAt.current = Date.now();
      }
    }
    let lastPosition=p.getCurrentTime(), lastProgress=Date.now(), stalled=false;
    const timer = window.setInterval(() => {
      if (failed.current) { clearInterval(timer); return; }
      if (p.getPlayerState() === 0) { clearInterval(timer); return; }
      const position=p.getCurrentTime(); let playerState=p.getPlayerState();
      if (position !== lastPosition || playerState === 2 || state.action === "pause" || autoplayBlocked.current) {lastPosition=position;lastProgress=Date.now();stalled=false;}
      if (Date.now()-lastProgress >= 15000 && state.action !== "pause" && !autoplayBlocked.current && !stalled) { stalled=true; report("stalled"); }
      // Self-heal for a server-requested unmute Chrome refused: the
      // clip paused the moment it was unmuted without a gesture.
      // Restore muted playback rather than leaving the show silent
      // AND frozen — the dashboard hears "playing-muted" again.
      // (A host pause inside this short window is the one thing this
      // cannot tell apart; it resumes muted once and the host can
      // pause again.)
      if (unmuteHealAt.current && Date.now() - unmuteHealAt.current < 1500 && playerState === 2) {
        unmuteHealAt.current = 0;
        p.mute(); soundMuted.current = true; p.playVideo(); report("playing-muted");
        // Re-read: the status line below reports this tick's state,
        // and the heal just changed it — a stale "paused" here would
        // contradict the restore the dashboard just heard.
        playerState = p.getPlayerState();
      }
      if (playerState === 1 && soundMuted.current !== p.isMuted()) {soundMuted.current=p.isMuted();report(soundMuted.current ? "playing-muted" : "playing");}
      if (latest.current && (playerState === 1 || playerState === 2)) statusCallback.current?.({playbackId:latest.current.playbackId,status:playerState === 1 ? p.isMuted() ? "playing-muted" : "playing" : "paused",position:Math.max(latest.current.start,position)});
      if (state.end !== null && p.getCurrentTime() >= state.end) {
        if (state.card) {
          // The card's configured duration elapsed: pause and HOLD
          // the completed card visible. Never stop it, hide it, or
          // report "ended" — the overlay only clears the card on
          // "ended", and the card must stay up until the host hides
          // it with the next press.
          if (!durationHeld.current) { durationHeld.current = true; p.pauseVideo(); report("paused"); }
        } else { clearInterval(timer); p.stopVideo(); setHidden(true); report("ended"); }
      }
    }, 200);
    return () => clearInterval(timer);
  }, [ready, state?.playbackId, state?.action, state?.at, active]);
  useEffect(()=>{if (ready && player.current && state) {player.current.setVolume(state.volume);if(state.startMuted === true || forceMuted)player.current.mute();/* Never unmute here: unmuting without a user gesture pauses the video (Chrome autoplay policy), and no gesture can ever reach the overlay page. Muted playback is the fallback, not a state to escape from. */}},[ready,state?.volume,state?.startMuted,forceMuted]);
  if (!active || !state) return null;
  // A Clip Card renders as one finished object — frame, fitted video,
  // bow sticker — in its 1280x720 card space, scaled by the card view
  // to fill the overlay. While the card is prepared backstage it stays
  // mounted (its player keeps loading) but invisible, so the live
  // content underneath is untouched until the host displays it. The
  // card has no "Video length" label: the live composition is exactly
  // frame + video + bow.
  // Full screen over the background (Jessica, 2026-12-20 16:03 CST):
  // the displayed card covers the original background completely —
  // the section is opaque black behind the 16:9 card, so no looping
  // background shows through on any viewport — and it stays up until
  // the host hides it with the button. It never hides on its own:
  // unlike a plain clip, a card that reaches its end pauses and
  // holds, and the overlay only clears it on hide.
  if (state.card && !monitor) {
    return <section aria-label="YouTube Clip Card" style={{ position: "absolute", inset: 0, zIndex: 80, background: "#000", display: hidden ? "none" : "block", visibility: state.backstage ? "hidden" : "visible" }}>
      <YouTubeClipCardView card={state.card} timerVideo={timerVideo} video={<><div ref={root} style={{ width: "100%", height: "100%" }} />{error && <p role="alert" style={{ position: "absolute", inset: 0, padding: 24, background: "#101827", color: "white" }}>{error}</p>}</>} />
    </section>;
  }
  // The YouTube frame and the bow sticker are a package with the clip, not
  // layers of their own: they render only while a clip is active, and the
  // whole package hides again the moment the clip ends, errors, or stops —
  // the looping animated backdrop underneath shows the rest of the time.
  // No scoreboard ever rides with the YouTube frame — and the timer rides
  // ONLY in the clip card's timer screen (Jessica, 2026-12-20): the
  // "no timer" half of the old rule is superseded for the timer video,
  // which plays in the frame's little timer screen when the host's
  // toggle is Clip. The bare frame (no clip card) carries no timer.
  // The dashboard's private monitor player stays bare: the framed preview
  // lives in the placement preview on the dashboard, not in the monitor.
  const sticker = monitor || state.sticker === null ? null : safeYoutubeSticker(state.sticker ?? defaultYoutubeSticker);
  const stickerLeft = state.placement.x + (sticker ? sticker.x / 100 * state.placement.width : 0);
  const stickerTop = state.placement.y + (sticker ? sticker.y / 100 * state.placement.height : 0);
  const stickerWidth = sticker ? sticker.width / 100 * state.placement.width : 0;
  const stickerHeight = sticker ? sticker.height / 100 * state.placement.height : 0;
  return <section aria-label={monitor ? "YouTube dashboard monitor" : "YouTube overlay player"} style={monitor ? { position: "absolute", left: state.placement.x+"%", top: state.placement.y+"%", width: state.placement.width+"%", height: state.placement.height+"%", zIndex: 80, background: "#000", display: hidden ? "none" : "block" } : { position: "absolute", inset: 0, zIndex: 80, display: hidden ? "none" : "block" }}>
    {!monitor && <img src={YOUTUBE_FRAME_ART} alt="" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", pointerEvents: "none" }} />}
    <div style={monitor ? { width: "100%", height: "100%" } : { position: "absolute", left: state.placement.x+"%", top: state.placement.y+"%", width: state.placement.width+"%", height: state.placement.height+"%", background: "#000" }}>
    {state.durationSeconds != null && <span style={{position:"absolute",top:-24,right:0,color:"white",background:"#101827",padding:"2px 6px",fontSize:12}}>Video length: {formatYoutubeDuration(state.durationSeconds)}</span>}
    <div ref={root} style={{ width: "100%", height: "100%" }}/>
    {error && <p role="alert" style={{ position:"absolute",inset:0,padding:24,background:"#101827",color:"white" }}>{error}</p>}
    </div>
    {!monitor && sticker && <img src={YOUTUBE_BOW_STICKER_ART} alt="Gift bow sticker covering the video title" style={{ position: "absolute", left: stickerLeft+"%", top: stickerTop+"%", width: stickerWidth+"%", height: stickerHeight+"%", zIndex: 81, pointerEvents: "none" }} />}
  </section>;
}
