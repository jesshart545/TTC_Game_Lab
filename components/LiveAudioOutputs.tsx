"use client";
import { useEffect, useRef, useState } from "react";
import OverlayAsset from "./OverlayAsset";
import YouTubeOverlayPlayer from "./YouTubeOverlayPlayer";
import type { YouTubeState } from "../lib/youtube";
import { isYoutubePackageArt } from "../lib/youtube";
import { assetPlaced } from "../lib/asset-filing";
import { overlayBackgroundHidden } from "../lib/overlay-background";
import { useLiveAudio } from "./useLiveAudio";
import { useLiveCards } from "./useLiveCards";
import { DjDeckEngine } from "./DjDeckPlayer";
import { SoundBoardEngine } from "./SoundBoardPlayer";
import RuntimeActionLayers, { useRuntimeActions } from "./RuntimeActionLayers";
import type { Project } from "../lib/project";

/** A pad's clip ending is the playing page reporting a fact, not a
 *  host command (Jessica, 2026-12-21): the clip ended on its own, so
 *  the pad must mark itself stopped — otherwise the host's next press
 *  stops it instead of playing it. The playing page has no host key,
 *  so it cannot send stop-pad; it reports "pad-ended" instead, and
 *  the server only ever stops a playing pad on that report, never
 *  starts one. Fire-and-forget: the 500ms poll picks the new state
 *  up, and a failed report just leaves the old behaviour (the pad
 *  stays marked playing until the host presses it). A duplicate
 *  report is a safe no-op. This reporter used to live on the
 *  published overlay; it moved here with the sound itself when the
 *  overlay went silent (Jessica, 2026-12-29). */
export async function reportLivePadEnded(slug: string, toolId: string, padId: string) {
  try { await fetch(`/api/live/${encodeURIComponent(slug)}/audio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ toolId, action: "pad-ended", arg: padId }) }); } catch { /* the pad stays marked playing; the host's next press stops it */ }
}

/** Every sound a published game makes, in one place (Jessica,
 *  2026-12-29): the published overlay is silent by design, and this
 *  is the only output that plays the game's audio — the soundboard
 *  pads and DJ decks/music from the shared live audio state, the
 *  clip audio and fired media and compositions through the same
 *  runtime the overlay runs, and the background loop's sound. It is
 *  rendered by the game's audio page (app/published/[slug]/audio)
 *  inside an off-screen box: the players run exactly as they do on
 *  the overlay, only nothing here is meant to be watched. Which
 *  pieces sound is driven by the same dashboard actions and the
 *  same live state as the overlay — this component makes no sound
 *  decisions of its own. */
export default function LiveAudioOutputs({ slug, project }: { slug: string; project: Project }) {
  const audio = useLiveAudio(slug);
  const cards = useLiveCards(slug);
  const runtime = useRuntimeActions(project);
  const [youtubeState, setYoutubeState] = useState<YouTubeState | null>(null);
  const fireRef = useRef(runtime.fire); fireRef.current = runtime.fire;
  const resetRef = useRef(runtime.resetGame); resetRef.current = runtime.resetGame;
  const resetTurnRef = useRef(runtime.resetTurn); resetTurnRef.current = runtime.resetTurn;

  // The same live event stream the overlay follows, for the pieces
  // that travel as events rather than audio state: clip playback
  // (youtube events), the fired controls that drive the runtime
  // (media runs, compositions, the timer, the background mute), and
  // the two resets. Trivia and card visuals are the overlay's side
  // of the same stream and are not followed here.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let cursor = 0;
    let initialized = false;
    const poll = async () => {
      try {
        const url = `/api/live/${encodeURIComponent(slug)}?${initialized ? `since=${cursor}` : "init=1"}`;
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("Live event service unavailable.");
        const data = await response.json();
        if (cancelled) return;
        initialized = true;
        cursor = data.cursor;
        for (const event of data.events || []) {
          if (event.type === "reset") { resetRef.current(); setYoutubeState(null); continue; }
          if (event.type === "reset-turn") { resetTurnRef.current(); setYoutubeState(null); continue; }
          if (event.type === "youtube" && event.payload) { setYoutubeState(event.payload as YouTubeState); continue; }
          if (event.type === "youtube-feedback" || event.type === "trivia") continue;
          const control = project.controls.find(item => item.id === event.controlId);
          if (!control) continue;
          fireRef.current(control, event.payload?.outcomes);
        }
      } catch { /* the next poll retries */ } finally { if (!cancelled) timer = window.setTimeout(poll, 1000); }
    };
    void poll();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [slug, project]);

  // The background loop and the placed layers, selected exactly as
  // the overlay selects them, so their sound follows the same
  // show/hide decisions (a hidden background is a silent one).
  const placedAssets = (project.assets || []).filter(asset => assetPlaced(asset) && (asset.url || asset.storageKey));
  const backgroundAsset = runtime.backgroundKey ? project.assets.find(asset => (asset.storageKey || asset.name) === runtime.backgroundKey) || placedAssets.find(asset => asset.role === "background") : placedAssets.find(asset => asset.role === "background");
  const layerAssets = placedAssets.filter(asset => asset.role !== "background" && !isYoutubePackageArt(asset.url));
  const liveCardStates = { ...runtime.cardStates, ...cards.states };
  const hideBackground = overlayBackgroundHidden(project, liveCardStates, youtubeState, runtime.backgroundOnly);

  return (
    <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: 320, height: 180, overflow: "hidden", pointerEvents: "none" }}>
      {backgroundAsset && !hideBackground && <OverlayAsset key={backgroundAsset.storageKey || backgroundAsset.name} asset={backgroundAsset} background playing forceMuted={runtime.backgroundMuted} />}
      {!runtime.backgroundOnly && (<>
        <div>{layerAssets.map((asset, index) => <OverlayAsset key={(asset.storageKey || asset.name) + index} asset={asset} />)}</div>
        <RuntimeActionLayers runtime={runtime} project={project} live liveCardStates={cards.states} />
        <YouTubeOverlayPlayer state={youtubeState} slug={slug} timerVideo={runtime.timerVideo} onStatus={(feedback) => { if (feedback.status === "ended") setYoutubeState(null); }} />
        {project.gameTools.filter(t => t.enabled && t.type === "dj-deck").map(t => <DjDeckEngine key={`engine-${t.id}`} project={project} tool={t} state={audio.deckStates[t.id]} />)}
        {project.gameTools.filter(t => t.enabled && t.type === "sound-board").map(t => <SoundBoardEngine key={`engine-${t.id}`} project={project} tool={t} state={audio.soundStates[t.id]} onPadEnded={(toolId, padId) => void reportLivePadEnded(slug, toolId, padId)} />)}
      </>)}
    </div>
  );
}
