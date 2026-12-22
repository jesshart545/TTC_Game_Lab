"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GameTool, Project } from "../lib/project";
import { freshSoundBoardState, soundPadsOf, soundVolume, type SoundBoardState } from "../lib/sound-board";
import { displayAssetUrl } from "../lib/asset-store";
import { playWithSound } from "../lib/audio-unlock";
import "./audio-tools.css";

// The Sound Board's overlay side. The ENGINE plays the pads' sounds
// from THIS page — the overlay page is where the audience's audio
// comes from; the dashboard only sends the fire/stop instructions
// through the shared state (lib/sound-board.ts). Every pad gets its
// own audio element, so pads can sound together. The engine runs
// whether or not the board's face was placed on the overlay; the
// FACE (SoundBoardVisual) is the separate, optional visual showing
// the pad labels when the creator placed the board.

export function SoundBoardVisual({ tool, state, preview = false }: { tool: GameTool; state?: SoundBoardState | null; preview?: boolean }) {
  const pads = soundPadsOf(tool.config);
  const title = String(tool.config.title || tool.name || "Sound Board");
  const accent = String((tool.config.appearance as Record<string, unknown> | undefined)?.accentColor || "#f5c542");
  const shown = state || freshSoundBoardState();
  return <div className="sound-face" style={{ border: `2px solid ${accent}` }}>
    <div className="sound-face-title" style={{ color: accent }}>{title}</div>
    {pads.length
      ? <div className="sound-face-pads">{pads.map(pad => <span key={pad.id} className={"sound-face-pad" + (!preview && shown.pads[pad.id]?.playing ? " playing" : "")}>{pad.label || "Sound"}</span>)}</div>
      : <div className="dj-face-status">Add sounds to the pads</div>}
  </div>;
}

export function SoundBoardEngine({ project, tool, state, onPadEnded }: { project: Project; tool: GameTool; state?: SoundBoardState | null; onPadEnded?: (toolId: string, padId: string) => void }) {
  const pads = useMemo(() => soundPadsOf(tool.config), [tool.config]);
  const assetsByKey = useMemo(() => {
    const map = new Map<string, Project["assets"][number]>();
    for (const asset of project.assets || []) {
      const key = asset.storageKey || asset.name;
      if (!map.has(key)) map.set(key, asset);
    }
    return map;
  }, [project.assets]);
  const elements = useRef(new Map<string, HTMLAudioElement>());
  const lastNonce = useRef<Record<string, number>>({});
  const [blocked, setBlocked] = useState(false);
  // A stored URL stripped on save or expired (a presigned URL lives
  // 7 days) must not silence a pad: a server-stored asset resolves
  // through the same-origin asset route, the way OverlayAsset falls
  // back (Jessica, 2026-12-20 — a pad press must sound on the
  // overlay). The stored URL stays the primary; the route fills in
  // when it fails to load. The elements preload, so the swap happens
  // before the pad is pressed, not after.
  const [srcByPad, setSrcByPad] = useState<Record<string, string>>({});
  const shown = state || freshSoundBoardState();

  useEffect(() => {
    for (const pad of pads) {
      const el = elements.current.get(pad.id);
      if (!el) continue;
      // The host's volume, from the shared state — one volume for
      // the whole board, applied before any play so a press never
      // sounds at the wrong level.
      el.volume = soundVolume(shown) / 100;
      const padState = shown.pads[pad.id];
      const nonce = padState?.nonce ?? 0;
      if (lastNonce.current[pad.id] === nonce) continue;
      if (padState?.playing) {
        // A blocked play must NOT consume the attempt (Jessica,
        // 2026-12-21): on the published overlay there is no gesture
        // for the browser to unlock sound with, so the first play()
        // is rejected — and the pad must keep re-trying on every
        // poll until it sounds, not wait for a click on the overlay
        // that may never come. The nonce is spent only once the
        // sound actually starts, so a pad that already played never
        // replays. (A stop spends its nonce at once — pausing cannot
        // be blocked.) The effect also re-runs when a failed URL
        // swaps to the fallback route (srcByPad), so the swapped
        // source gets its play attempt too. playWithSound (lib/
        // audio-unlock.ts) tries with sound and does NOT fall back
        // to muted for a pad: a pad played muted is silence the
        // audience never gets back, so the pad stays paused and the
        // retry keeps attempting with sound instead.
        el.currentTime = 0;
        void playWithSound(el, false).then((result) => { if (result === "sounded") { lastNonce.current[pad.id] = nonce; setBlocked(false); } else setBlocked(true); });
      } else {
        lastNonce.current[pad.id] = nonce;
        el.pause();
        el.currentTime = 0;
      }
    }
  }, [shown, pads, srcByPad]);

  const enableAudio = () => {
    for (const pad of pads) {
      if (!shown.pads[pad.id]?.playing) continue;
      const el = elements.current.get(pad.id);
      // A gesture on the overlay document is activation, so
      // unmuting here is allowed — make sure the pad is unmuted
      // before playing, in case an earlier attempt left it muted.
      if (el) { el.muted = false; void playWithSound(el, false).then((result) => { if (result === "sounded") setBlocked(false); }); }
    }
  };
  // No "Enable audio" button on the audience overlay (Jessica,
  // 2026-12-17 20:26): the audio must play, not wait behind a
  // button the user never put there. Any gesture on the overlay
  // document itself enables sound here at once, with no visible UI;
  // every new pad press already re-attempts audible play.
  useEffect(() => {
    if (!blocked) return;
    window.addEventListener("pointerdown", enableAudio);
    window.addEventListener("keydown", enableAudio);
    return () => { window.removeEventListener("pointerdown", enableAudio); window.removeEventListener("keydown", enableAudio); };
  }, [blocked, shown, pads]);
  return <>
    {/* One press plays its sound exactly once (Jessica,
      2026-12-19): a sound-board pad never loops, whatever the
      clip's editor settings say — the loop flag is forced off
      here, not read from the asset. And a clip that ends on its
      own marks its pad stopped (Jessica, 2026-12-21): the next
      press then plays it again, instead of stopping a pad that
      already finished. */}
    {pads.map(pad => {
      const asset = assetsByKey.get(pad.assetKey);
      const route = asset ? displayAssetUrl(asset) : undefined;
      const src = srcByPad[pad.id] || asset?.url || route;
      if (!src) return null;
      return <audio key={pad.id} ref={el => { if (el) { el.volume = soundVolume(shown) / 100; elements.current.set(pad.id, el); } else elements.current.delete(pad.id); }} src={src} preload="auto" loop={false} onError={() => { if (route && route !== src) setSrcByPad(prev => ({ ...prev, [pad.id]: route })); }} onEnded={() => { if (shown.pads[pad.id]?.playing) onPadEnded?.(tool.id, pad.id); }} />;
    })}
  </>;
}
