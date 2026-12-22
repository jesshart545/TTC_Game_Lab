"use client";
import { useEffect, useState } from "react";
import type { GameTool, Project } from "../lib/project";
import { freshSoundBoardState, soundPadsOf, soundVolume, type SoundBoardAction, type SoundBoardState } from "../lib/sound-board";
import "./audio-tools.css";

// The Sound Board's host panel (Jessica, 2026-11-23): a grid of
// pads, one per sound the creator loaded onto the board. Tapping a
// pad fires its sound; tapping a sounding pad stops it. This panel
// sends instructions only — every sound plays on the overlay page
// (components/SoundBoardPlayer), never from the dashboard, because
// the overlay page is where the audience's audio comes from.
//
// The panel is always on the dashboard (Jessica, 2026-12-19): a
// small sound board, always accessible — not hidden, not behind a
// toggle, nothing to open or show first. The pads and the volume
// control are always here; pressing a pad sends its sound to the
// overlay. There is no "Show Sound Board" button anymore.
export function SoundBoardHostPanel({ tool, project, state, onCommand }: { tool: GameTool; project: Project; state?: SoundBoardState | null; onCommand: (toolId: string, action: SoundBoardAction, arg?: string) => Promise<void> | void }) {
  const [message, setMessage] = useState("");
  const pads = soundPadsOf(tool.config);
  const shown = state || freshSoundBoardState();
  const volume = soundVolume(shown);
  const [localVolume, setLocalVolume] = useState(volume);
  // The slider follows the shared volume: a change from another
  // screen re-syncs it. While the host drags, the shared value has
  // not moved yet, so this does not fire mid-drag and snap the
  // slider back.
  useEffect(() => { setLocalVolume(soundVolume(state)); }, [state?.volume]);
  const soundName = (assetKey: string) => project.assets.find(a => (a.storageKey || a.name) === assetKey)?.name || "Missing sound";
  const run = async (padId: string, playing: boolean) => {
    try { await onCommand(tool.id, playing ? "stop-pad" : "play-pad", padId); setMessage(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Sound board action failed."); }
  };
  // Volume commits on release, not on every tick of the drag: the
  // live command carries the state's version, so a stream of sends
  // would trip over each other. An unchanged value sends nothing.
  const commitVolume = async (value: number) => {
    if (value === soundVolume(state)) return;
    try { await onCommand(tool.id, "set-volume", String(value)); setMessage(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Volume change failed."); setLocalVolume(soundVolume(state)); }
  };
  return <section className="card-host sound-host" aria-label={`${tool.name} host controls`}>
    <h3>{tool.name}</h3>
    <div className="sound-volume">
      <label htmlFor={`sound-volume-${tool.id}`}>Volume</label>
      <input id={`sound-volume-${tool.id}`} type="range" min={0} max={100} step={1} value={localVolume} aria-label="Sound board volume"
        onChange={e => setLocalVolume(Number(e.target.value))}
        onPointerUp={e => void commitVolume(Number(e.currentTarget.value))}
        onBlur={e => void commitVolume(Number(e.currentTarget.value))}
        onKeyUp={e => void commitVolume(Number(e.currentTarget.value))} />
      <span aria-live="polite">{localVolume}</span>
    </div>
    {!pads.length
      ? <p>No sounds on this board yet. Ask Jewel to fill the pads from your sounds, or add them in the board&apos;s editor.</p>
      : <div className="sound-pads">
        {pads.map(pad => {
          const playing = Boolean(shown.pads[pad.id]?.playing);
          return <button type="button" key={pad.id} className={playing ? "playing" : ""} aria-pressed={playing} onClick={() => void run(pad.id, playing)}>
            <span className="pad-label">{playing ? "⏹ " : "▶ "}{pad.label || "Sound"}</span>
            <span className="pad-sound">{soundName(pad.assetKey)}</span>
          </button>;
        })}
      </div>}
    {/* Test overlay sound (Jessica, 2026-12-22): the browser blocks
      sound on the overlay until the overlay page itself is clicked,
      so the host checks it here, on the dashboard, before the show.
      This plays the first pad on the overlay — if it is silent, the
      overlay needs one click (or Interact on the OBS browser
      source) to enable sound, then test again. Dashboard only: it
      never appears on the audience overlay. */}
    {pads.length > 0 && <div className="sound-test">
      <button type="button" onClick={() => void run(pads[0].id, false)}>Test overlay sound</button>
      <p>Plays the first pad on the overlay. If you don&apos;t hear it, click the overlay window once to enable sound, then test again.</p>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
