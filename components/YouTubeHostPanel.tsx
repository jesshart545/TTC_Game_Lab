"use client";
import { FormEvent, Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { clipTime, formatYoutubeDuration, safeYoutubePlacement, youtubeId, youtubePlacement, defaultYoutubeSticker, safeYoutubeSticker, autoClipPickDefaults } from "../lib/youtube";
import type { YouTubeClipCard, YouTubeState, YouTubeVideo, YouTubePlacement, YouTubeSticker } from "../lib/youtube";
import type { PrivatePlaybackControls } from "./YouTubeOverlayPlayer";
import YouTubeOverlayPlayer from "./YouTubeOverlayPlayer";
import YouTubePlacementPreview from "./YouTubePlacementPreview";
import YouTubeClipCardPanel from "./YouTubeClipCardPanel";
import "./youtube.css";
const countryNames = new Intl.DisplayNames(["en"], {type:"region"});
const playbackCountries = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ").map(code=>({code,name:countryNames.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name,"en"));

// The live YouTube playback state, shared by the full YouTube panel
// and the top clip Play/Pause key (Jessica, 2026-12-21 13:23 CST):
// both read the same state, so the key never doubles the live
// status calls while the dashboard is open. Draft dashboards follow
// the preview state the page passes in (no polling); live
// dashboards share one poll per slug, refcounted — the interval
// stops when the last reader unmounts.
type YoutubeLiveSnapshot = {
  state: YouTubeState | null;
  feedback: { playbackId: string; status: string; errorCode?: number } | null;
  configured: boolean | null;
  error: string;
};
const youtubeLiveFeeds = new Map<string, { listeners: Set<(snap: YoutubeLiveSnapshot) => void>; timer: ReturnType<typeof setTimeout> | null; stopped: boolean; snapshot: YoutubeLiveSnapshot }>();
function subscribeYoutubeLive(slug: string, hostKey: string, listener: (snap: YoutubeLiveSnapshot) => void): () => void {
  const key = slug + "\n" + hostKey;
  let feed = youtubeLiveFeeds.get(key);
  if (!feed) {
    feed = { listeners: new Set(), timer: null, stopped: false, snapshot: { state: null, feedback: null, configured: null, error: "" } };
    youtubeLiveFeeds.set(key, feed);
    const endpoint = "/api/live/" + encodeURIComponent(slug) + "/youtube";
    const poll = async () => {
      if (feed!.stopped) return;
      try {
        const response = await fetch(endpoint + "?mode=status", { headers: { "x-host-key": hostKey }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to check the overlay player.");
        feed!.snapshot = { state: data.state ?? null, feedback: data.feedback ?? null, configured: data.searchConfigured ?? null, error: "" };
      } catch (e) {
        feed!.snapshot = { ...feed!.snapshot, error: e instanceof Error ? e.message : "Unable to check the overlay player." };
      }
      if (feed!.stopped) return;
      feed!.listeners.forEach(fn => fn(feed!.snapshot));
      feed!.timer = setTimeout(() => void poll(), 1500);
    };
    void poll();
  }
  feed.listeners.add(listener);
  listener(feed.snapshot);
  return () => {
    feed!.listeners.delete(listener);
    if (feed!.listeners.size === 0) {
      feed!.stopped = true;
      if (feed!.timer) clearTimeout(feed!.timer);
      youtubeLiveFeeds.delete(key);
    }
  };
}
function applyYoutubeLiveState(slug: string, hostKey: string, next: YouTubeState) {
  const feed = youtubeLiveFeeds.get(slug + "\n" + hostKey);
  if (!feed) return;
  feed.snapshot = { ...feed.snapshot, state: next, feedback: null };
  feed.listeners.forEach(fn => fn(feed.snapshot));
}
function useYoutubeLiveState({ preview, slug, hostKey, previewState, previewFeedback }: {
  preview: boolean; slug?: string; hostKey?: string;
  previewState?: YouTubeState | null; previewFeedback?: { playbackId: string; status: string; errorCode?: number } | null;
}): YoutubeLiveSnapshot & { applyState: (next: YouTubeState) => void } {
  const [snapshot, setSnapshot] = useState<YoutubeLiveSnapshot>({ state: null, feedback: null, configured: null, error: "" });
  // A draft dashboard also keeps the last state its own commands
  // returned: a caller may pass onCommand without passing the
  // preview state back, and the panel still has to follow what it
  // just sent — the old local state did exactly this.
  const [previewApplied, setPreviewApplied] = useState<YouTubeState | null>(null);
  useEffect(() => {
    if (preview || !slug || !hostKey) return;
    return subscribeYoutubeLive(slug, hostKey, setSnapshot);
  }, [preview, slug, hostKey]);
  useEffect(() => { if (preview) setPreviewApplied(previewState ?? null); }, [preview, previewState]);
  if (preview) return { state: previewState ?? previewApplied, feedback: previewFeedback ?? null, configured: null, error: "", applyState: (next: YouTubeState) => setPreviewApplied(next) };
  return { ...snapshot, applyState: (next: YouTubeState) => { if (slug && hostKey) applyYoutubeLiveState(slug, hostKey, next); } };
}

// The clip Play/Pause key at the TOP of the dashboard (Jessica,
// 2026-12-21 13:23 CST): the one control for a clip that is up —
// the host pauses and resumes the clip video from here, next to
// the other overlay keys, without scrolling down to the YouTube
// search and staging area. One key only, Play/Pause: there is
// never a Stop & Hide key up here — the Clip Card button (already
// in the show keys) is what hides the card (Jessica, 2026-12-21
// 13:25 CST). And it is ONLY the clip video: it never touches the
// timer, and the timer starting or stopping never plays or pauses
// the clip — the two are completely separate (Jessica, 2026-12-21
// 13:28 CST). This key sends only the YouTube pause/resume
// commands, through the same sender the full panel uses.
export function YouTubeLiveControls({ slug, hostKey, onCommand, previewState, previewFeedback }: {
  slug?: string; hostKey?: string;
  onCommand?: (command: Record<string, unknown>) => Promise<YouTubeState>;
  previewState?: YouTubeState | null; previewFeedback?: { playbackId: string; status: string; errorCode?: number } | null;
}) {
  const live = useYoutubeLiveState({ preview: Boolean(onCommand), slug, hostKey, previewState, previewFeedback });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currentState = live.state, currentFeedback = live.feedback;
  const active = currentState && currentState.action !== "stop" && !["error", "timeout", "ended"].includes(currentFeedback?.playbackId === currentState.playbackId ? currentFeedback.status : "");
  const playerStatus = currentFeedback && currentState && currentFeedback.playbackId === currentState.playbackId ? currentFeedback.status : "";
  // Paused is the player's own paused state: a staged package
  // lands with action "pause", so it is covered the same way.
  // Either way the key offers Play, which resumes the same clip
  // — it never restarts or re-stages it.
  const paused = currentState?.action === "pause" || playerStatus === "paused";
  async function toggle() {
    if (busy || !active) return;
    const action = paused ? "resume" : "pause";
    setBusy(true); setError("");
    try {
      let next: YouTubeState;
      if (onCommand) next = await onCommand({ action });
      else {
        const response = await fetch("/api/live/" + encodeURIComponent(slug!), { method: "POST", headers: { "Content-Type": "application/json", ...(hostKey ? { "x-host-key": hostKey } : {}) }, body: JSON.stringify({ youtube: { action } }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not send the player command.");
        next = data.state;
      }
      live.applyState(next);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send the player command."); }
    finally { setBusy(false); }
  }
  return <>
    <div className="youtube-live-controls" aria-label="Clip play and pause">
      <button type="button" disabled={busy || !active} aria-label={paused ? "Play the clip on the overlay" : "Pause the clip on the overlay"} onClick={() => void toggle()}>{paused ? "▶ Play" : "⏸ Pause"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </>;
}

export default function YouTubeHostPanel({ slug, hostKey, placement: initialPlacement, card, onCardChange, onCommand, previewState, previewFeedback, canShow = true, hideDirectOverlayControls = false, hideLiveControls = false, autoSearch, autoClipFlow = false }: {
  slug?: string; hostKey?: string; placement?: YouTubePlacement; canShow?:boolean; hideDirectOverlayControls?: boolean;
  // The Yippee Ki Yay auto clip flow (Jessica, 2026-12-30), passed
  // only by Yippee's published dashboard: autoSearch carries the
  // title a wheel spin just drew from a clip category — when its
  // nonce changes, the panel puts the title in the search box and
  // runs the search itself, so the host only picks from the clip
  // options. autoClipFlow gives a pick on this surface the auto
  // flow's Clip Card defaults (whole video fitted in the frame,
  // sound on, no timing setup needed). Panels that receive neither
  // prop behave exactly as they always have.
  autoSearch?: { title: string; nonce: number } | null;
  autoClipFlow?: boolean;
  // Hide the panel's own Pause / Resume / Stop & hide row when the
  // top Play/Pause key is showing instead (Jessica, 2026-12-21):
  // Yippee passes this with hideDirectOverlayControls, because its
  // Clip Card button is what hides the card — so there is never a
  // Stop & Hide key anywhere on its dashboard. Other projects keep
  // the row: they have no Clip Card button to hide with. The live
  // Enable audio key stays in the panel either way.
  hideLiveControls?: boolean;
  card?: YouTubeClipCard; onCardChange?: (card: YouTubeClipCard) => void;
  previewState?: YouTubeState | null; previewFeedback?: {playbackId:string;status:string;errorCode?:number}|null;
  onCommand?: (command: Record<string, unknown>) => Promise<YouTubeState>;
}) {
  const destination=onCommand ? "overlay preview" : "overlay";
  const id = useId();
  const privateControls=useRef<PrivatePlaybackControls|null>(null);
  const [privateReady,setPrivateReady]=useState(false), [privateStatus,setPrivateStatus]=useState("");
  const [region,setRegion] = useState("US");
  const rejected = useRef(new Set<string>());
  const [query,setQuery] = useState(""), [link,setLink] = useState(""), [results,setResults] = useState<YouTubeVideo[]>([]);
  // The result preview (auto clip flow surface only): the video id
  // of the candidate the host is watching through right here in the
  // panel, to see if — and when — the title appears and needs the
  // bow. Dashboard-only: it is a plain embedded player, it never
  // sends a command anywhere, and picking stays a separate press
  // on the result itself.
  const [previewId,setPreviewId] = useState<string|null>(null);
  const [selected,setSelected] = useState<YouTubeVideo|null>(null), [start,setStart] = useState("0"), [end,setEnd] = useState("");
  const [volume,setVolume] = useState(80), [placement,setPlacement] = useState(safeYoutubePlacement(initialPlacement || youtubePlacement));
  const [sticker,setSticker] = useState<YouTubeSticker>(defaultYoutubeSticker);
  const [busy,setBusy] = useState(false), [message,setMessage] = useState(""), [error,setError] = useState("");
  // The playback state, shared with the top Play/Pause key through
  // the hook above: one poll per slug on a live dashboard, the
  // preview state the page passes in on a draft one. The key and
  // this panel always agree, because they read the same state.
  const live = useYoutubeLiveState({ preview: Boolean(onCommand), slug, hostKey, previewState, previewFeedback });
  const state = live.state, feedback = live.feedback, configured = live.configured;
  // The poll's own error rides with the shared state; command and
  // lookup errors use the local one. Either shows in the alert.
  const shownError = error || live.error;
  useEffect(()=>{setPlacement(safeYoutubePlacement(initialPlacement || youtubePlacement));},[initialPlacement?.x,initialPlacement?.y,initialPlacement?.width,initialPlacement?.height]);
  const endpoint = slug ? "/api/live/"+encodeURIComponent(slug)+"/youtube" : "/api/youtube";
  const headers: Record<string,string> = hostKey ? { "x-host-key":hostKey } : {};
  // The one YouTube search, shared by the Search button and the
  // wheel's auto-search: fetch the playable results for an explicit
  // query and show them. A manual search keeps the current
  // selection, exactly as it always has; the auto-search starts a
  // fresh round, so it clears the previous pick along with the
  // previous results.
  async function runSearch(value: string, clearSelection: boolean) {
    setBusy(true); setError(""); setMessage("");
    try {
      if (!value) throw new Error("Enter something to search for.");
      const response = await fetch(endpoint+"?"+new URLSearchParams({q:value,region}), { headers,cache:"no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "YouTube request failed.");
      const videos=(data.videos || []).filter((video:YouTubeVideo)=>!rejected.current.has(video.id));
      setResults(videos);
      setPreviewId(null);
      if (clearSelection) setSelected(null);
      setMessage(videos.length ? "Choose a video. Nothing will appear on the overlay yet." : "No playable videos found. Try another search.");
    } catch(e) { setError(e instanceof Error ? e.message : "YouTube request failed."); }
    finally { setBusy(false); }
  }
  async function lookup(e: FormEvent, fromLink = false) {
    e.preventDefault(); if (busy) return;
    if (!fromLink) { await runSearch(query.trim(), false); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const value = youtubeId(link);
      if (!value) throw new Error("Enter a valid YouTube link.");
      const response = await fetch(endpoint+"?"+new URLSearchParams({video:value,region}), { headers,cache:"no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "YouTube request failed.");
      if(rejected.current.has(data.video.id)) throw new Error("YouTube rejected this video during playback. Choose another video.");
      setSelected(data.video); setSticker(defaultYoutubeSticker); setMessage(hideDirectOverlayControls ? `Video selected privately. Place the bow sticker over the title, then stage it on the Clip Card below.` : `Video selected privately. Place the bow sticker over the title, then push the package to the overlay.`);
    } catch(e) { setError(e instanceof Error ? e.message : "YouTube request failed."); }
    finally { setBusy(false); }
  }
  // The wheel's auto-search (Yippee Ki Yay published dashboard,
  // Jessica, 2026-12-30): after a spin draws a clip-category title,
  // the page hands the title over with a fresh nonce and the search
  // runs itself — the host only picks from the clip options. The
  // nonce guard keeps a re-render from searching twice for the same
  // draw, and a missing or empty title changes nothing.
  const autoSearchNonce = useRef(0);
  useEffect(()=>{
    if (!autoSearch || !autoSearch.title || autoSearch.nonce === autoSearchNonce.current) return;
    autoSearchNonce.current = autoSearch.nonce;
    setQuery(autoSearch.title);
    void runSearch(autoSearch.title, true);
  },[autoSearch]);
  // Push sends the whole package — clip in its frame with the bow sticker
  // placed over the title — to the overlay all at once, and it lands PAUSED.
  // The host starts it from this dashboard with Play package on overlay.
  // There is no play control on the overlay itself: it is strictly the
  // broadcast version of the package stacked here.
  // Yippee Ki Yay hides these direct controls (hideDirectOverlayControls):
  // its clips reach the overlay only through the reusable Clip Card
  // button — stage the card, then show it (and play it), hide it.
  // The shared sender for YouTube commands — the plain package actions
  // below and the reusable Clip Card's prepare/display/hide cycle
  // both go through it, live (POST) or draft (onCommand). It stores
  // the new live state so the dashboard status follows at once.
  async function sendYoutube(body: Record<string, unknown>): Promise<YouTubeState> {
    let next: YouTubeState;
    if (onCommand) next = await onCommand(body);
    else {
      const response = await fetch("/api/live/"+encodeURIComponent(slug!), { method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({youtube:body}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not send the player command.");
      next = data.state;
    }
    // The shared state updates at once, so the top Play/Pause key
    // follows the same command without waiting for the next poll;
    // on a draft dashboard the page already set the preview state
    // before this promise resolved, so this is a no-op there.
    live.applyState(next);
    return next;
  }
  async function command(action: "play"|"pause"|"resume"|"stop"|"stage"|"unmute") {
    if (busy) return; setBusy(true); setError(""); setMessage("");
    try {
      const begin = clipTime(start), finish = end.trim() ? clipTime(end) : null;
      if ((action === "play" || action === "stage") && (!selected || begin === null || end.trim() && finish === null || finish !== null && begin !== null && finish <= begin)) throw new Error("Choose a video and a valid start/end range.");
      if ((action === "play" || action === "stage") && selected?.durationSeconds && (begin! >= selected.durationSeconds || finish !== null && finish > selected.durationSeconds + 1)) throw new Error("Choose clip times within the video's length ("+formatYoutubeDuration(selected.durationSeconds)+").");
      const body = { action, ...(action === "play" || action === "stage" ? { videoId:selected!.id,region,startMuted:false,start:begin,end:finish,volume,placement,sticker } : {}) };
      await sendYoutube(body);
      setMessage(action === "stop" ? `YouTube stopped and hidden on the ${destination}.` : action === "stage" ? `Package is on the ${destination}, paused in its frame with the bow sticker placed. Press Play package on overlay when ready.` : action === "play" ? `Play sent to the ${destination}. Waiting for the player…` : action === "pause" ? `Pause sent to the ${destination}.` : action === "unmute" ? `Enable audio sent to the ${destination} — the clip tries sound; if the browser still blocks it, it keeps playing muted.` : `Resume sent to the ${destination}.`);
    } catch(e) { setError(e instanceof Error ? e.message : "Could not send the player command."); }
    finally { setBusy(false); }
  }
  // The shared hook already resolved preview vs live, so the
  // current state is the live state either way.
  const currentState = state;
  const currentFeedback = feedback;
  useEffect(()=>{
    if (!currentState || !currentFeedback || currentFeedback.playbackId !== currentState.playbackId || ![100,101,150].includes(currentFeedback.errorCode || 0)) return;
    const videoId=currentState.videoId;
    rejected.current.add(videoId);
    setResults(previous=>previous.filter(video=>video.id!==videoId));
    setSelected(previous=>previous?.id===videoId ? null : previous);
  },[currentState?.playbackId,currentState?.videoId,currentFeedback?.playbackId,currentFeedback?.errorCode]);
  const active = currentState && currentState.action !== "stop" && !["error","timeout","ended"].includes(currentFeedback?.playbackId===currentState.playbackId ? currentFeedback.status : "");
  const packagePaused = Boolean(currentState && currentState.action === "pause" && !["playing","playing-muted","error","timeout","ended"].includes(currentFeedback?.playbackId===currentState.playbackId ? currentFeedback.status : ""));
  const playerStatus = currentFeedback && currentState && currentFeedback.playbackId === currentState.playbackId ? currentFeedback.status : "";
  const statusText: Record<string,string> = {loading:"YouTube is loading the video…",stalled:"YouTube has not made playback progress. The player remains available; retry or choose another video when ready.",buffering:"YouTube is buffering the video…",timeout:"The video did not start or stopped buffering. It has been hidden; retry or choose another video.","playing-muted":"The clip is playing muted on the overlay — the browser blocked sound. Sound cannot be switched on from this dashboard alone: press Enable audio on overlay to try sound (the clip keeps playing muted if the browser still refuses), or click the overlay page itself — that click enables sound.",playing:"Playing on the overlay.",paused:"Paused on the overlay.",ended:"The clip has finished.",blocked:"The browser blocked sound, so the clip is playing muted on the overlay. Sound cannot be switched on from this dashboard alone: press Enable audio on overlay to try sound, or click the overlay page itself.",error:"This video cannot play on the overlay. Choose another video."};
  // The previewed candidate, if it is still in the current results:
  // a fresh search closes the preview (the results it came from are
  // gone), and the player below renders only while this is set.
  const previewVideo = previewId ? results.find(video=>video.id===previewId) ?? null : null;
  // The private player never consumes broadcast state or sends overlay commands.
  const monitorState = useMemo<YouTubeState|null>(()=>{
    if (!selected) return null;
    return {action:"pause",videoId:selected.id,title:selected.title,start:0,end:null,position:0,at:0,volume,startMuted:false,durationSeconds:selected.durationSeconds,placement:{x:0,y:0,width:100,height:100},playbackId:"dashboard-selected-"+selected.id};
  },[selected?.id,selected?.durationSeconds,volume]);
  return <section className="youtube-host-panel" aria-label="YouTube host controls">
    <h3>YouTube · Live clips</h3><p>Search and selection stay on this dashboard. {hideDirectOverlayControls ? "Stage the clip on the Clip Card below, then show it with the Clip Card button." : onCommand ? "Push package affects only the draft canvas. Publish the tested dashboard and overlay when ready." : "The audience sees a video only after you push the framed package to the overlay and press Play package on overlay."}</p>
    {configured === false && <p role="status">YouTube search needs the site's Google API connection. Checking and playing a YouTube link is available.</p>}
    <label htmlFor={id+"-country"}>Playback country<select id={id+"-country"} value={region} onChange={e=>{setRegion(e.target.value);setResults([]);setSelected(null);rejected.current.clear();setMessage("Search again to check videos for this country.");}}>{playbackCountries.map(country=><option key={country.code} value={country.code}>{country.name}</option>)}</select></label>
    <form onSubmit={e=>void lookup(e)} className="youtube-search"><label htmlFor={id+"-search"}>Search YouTube</label><div><input id={id+"-search"} value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} placeholder="Song, artist, video or topic"/><button disabled={busy || !query.trim() || configured === false}>Search</button></div></form>
    <form onSubmit={e=>void lookup(e,true)} className="youtube-search"><label htmlFor={id+"-link"}>Or paste a YouTube link</label><div><input id={id+"-link"} value={link} onChange={e=>setLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=…"/><button disabled={busy || !link.trim()}>Check link</button></div></form>
    <div className="youtube-results">{results.map(item=><Fragment key={item.id}><button type="button" aria-pressed={selected?.id===item.id} disabled={busy} onClick={()=>{setSelected(item);setSticker(defaultYoutubeSticker);setError("");setMessage(hideDirectOverlayControls ? `Video selected privately. Place the bow sticker over the title, then stage it on the Clip Card below.` : `Video selected privately. Place the bow sticker over the title, then push the package to the overlay.`);}}>{item.thumbnail&&<img src={item.thumbnail} alt=""/>}<span><strong>{item.title}</strong><small>{item.channel} · {item.live ? "Live" : formatYoutubeDuration(item.durationSeconds)}</small></span></button>{autoClipFlow && <button type="button" className="youtube-preview-toggle" aria-expanded={previewId===item.id} onClick={()=>setPreviewId(previewId===item.id ? null : item.id)}>{previewId===item.id ? "Close preview" : "Preview"}</button>}</Fragment>)}</div>
    {/* The candidate preview (auto clip flow surface only, Jessica,
      2026-12-30): the host plays a result right here, where they
      choose it, to watch through the clip and see if — and when —
      the title appears and needs the bow over it. A plain embedded
      YouTube player: it lives on this dashboard only, sends no
      command to the overlay or the live state, and picking the
      clip stays a separate press on the result above. One preview
      at a time; Stop preview closes it and returns to the list. */}
    {autoClipFlow && previewVideo && <div className="youtube-preview" aria-label="Clip preview">
      <iframe title={`Preview: ${previewVideo.title}`} src={`https://www.youtube.com/embed/${previewVideo.id}?autoplay=1&rel=0`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
      <button type="button" onClick={()=>setPreviewId(null)}>Stop preview</button>
    </div>}
    {selected && <p><strong>Selected privately:</strong> {selected.title} · {selected.live ? "Live" : formatYoutubeDuration(selected.durationSeconds)}</p>}
    {/* The placement preview and the private player are the direct
      Push-flow previews. Yippee hides the direct controls
      (hideDirectOverlayControls) because its clips reach the overlay
      only through the reusable Clip Card — but these two previews
      still showed the chosen clip a second and third time, on top
      of the Clip Card preview below, so it was not clear where the
      actual staging happens (Jessica, 2026-12-22: the clip showed
      3 times; the host still stages the Clip Card, still drags the
      bow to hide titles, and the clip auto-fills the frame). Hide
      them here, so on Yippee the clip shows only in the search
      results and in the Clip Card preview. Other projects keep
      them: they use the direct Push flow and need the placement
      preview and the private player. */}
    {selected && !hideDirectOverlayControls && <YouTubePlacementPreview video={selected} placement={placement} onChange={setPlacement} sticker={sticker} onStickerChange={setSticker}/>}
    {/* The Start/End/Volume row feeds the direct Push/Play flow.
      Yippee hides those controls (hideDirectOverlayControls) and
      the Clip Card below carries its own Start, Duration, Volume
      and Muted — so this row is orphaned on Yippee and its
      "Start" and "End" duplicate the Clip Card's own time inputs.
      Hide it here, so on Yippee the Clip Card is the one place
      that plainly asks for the starting second and how long the
      video should play (Jessica, 2026-12-22). Other projects keep
      it: they use the direct flow. */}
    {!hideDirectOverlayControls && <div className="youtube-clip-settings"><label>Start (seconds or m:ss)<input value={start} onChange={e=>setStart(e.target.value)}/></label><label>End (optional)<input value={end} onChange={e=>setEnd(e.target.value)} placeholder="Leave blank to play to the end"/></label><label>Volume<input type="range" min={0} max={100} value={volume} onChange={e=>setVolume(Number(e.target.value))}/>{volume}%</label></div>}
    {monitorState && !hideDirectOverlayControls && <div className="youtube-dashboard-monitor"><YouTubeOverlayPlayer state={monitorState} monitor onPrivateControls={controls=>{privateControls.current=controls;setPrivateReady(Boolean(controls));}} onStatus={feedback=>setPrivateStatus(feedback.status)}/><span className="youtube-monitor-label">Private player · play and hear this video here. Only the explicit show action sends it to the paired overlay.</span></div>}
    {selected && !hideDirectOverlayControls && <div className="youtube-player-controls" aria-label="Private playback controls"><button type="button" disabled={!privateReady} onClick={()=>privateControls.current?.play(volume)}>Play privately with sound</button><button type="button" disabled={!privateReady} onClick={()=>privateControls.current?.pause()}>Pause private player</button><span role="status">{privateStatus === "playing" ? "Private player is playing with sound enabled." : privateStatus === "playing-muted" ? "Private player is muted. Press Play privately with sound." : privateStatus === "buffering" ? "Private video is buffering." : privateStatus === "blocked" ? "Private playback was blocked. Click the video's own Play button." : privateStatus === "error" ? "YouTube could not play the private video." : "Private playback does not change the overlay."}</span></div>}
    {!hideDirectOverlayControls && <><div className="youtube-player-controls" aria-label="YouTube package controls"><button type="button" disabled={busy || !selected || !canShow || (!hostKey && !onCommand)} onClick={()=>void command("stage")}>Push package to overlay (paused)</button><button type="button" disabled={busy || !packagePaused} onClick={()=>void command("resume")}>Play package on overlay</button></div>
    <p><small>Push sends the clip in its frame with the bow sticker placed — all at once, paused. Play package on overlay starts it. The overlay has no controls of its own.</small></p></>}
    {(!hideLiveControls || !onCommand) && <div className="youtube-player-controls">{!hideDirectOverlayControls && <button type="button" disabled={busy || !selected || !canShow || (!hostKey && !onCommand)} onClick={()=>void command("play")}>Play on overlay</button>}{!hideLiveControls && <><button type="button" disabled={busy || !active} onClick={()=>void command("pause")}>Pause</button><button type="button" disabled={busy || !active} onClick={()=>void command("resume")}>Resume</button><button type="button" disabled={busy || !active} onClick={()=>void command("stop")}>Stop & hide</button></>}{!onCommand && <button type="button" disabled={busy || !active || (playerStatus !== "playing-muted" && playerStatus !== "blocked")} onClick={()=>void command("unmute")}>Enable audio on overlay</button>}</div>}
    <YouTubeClipCardPanel card={card} placement={placement} selected={selected} region={region} connected={Boolean((slug && hostKey) || onCommand)} liveState={currentState} feedback={currentFeedback ?? null} sendCommand={sendYoutube} onCardChange={onCardChange} pickDefaults={autoClipFlow ? autoClipPickDefaults : undefined} />
    {busy && <p role="status">Working…</p>}{shownError && <p role="alert">{shownError}</p>}{!shownError && <p role="status">{statusText[playerStatus] || message}</p>}
  </section>;
}
