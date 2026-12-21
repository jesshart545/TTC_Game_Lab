"use client";
import { useEffect, useState } from "react";
import type { GameTool, Project, ProjectEvent } from "../lib/project";
import { TIMER_VALUE_CHOICES, type TimerVideoTarget } from "../lib/timer-controls";

/**
 * The timer-value picker (Jessica, 2026-12-18): when the question
 * card button is pressed and the card shows on the overlay, the
 * host chooses the timer VALUE here — 5, 10, 15, 20 or 30 seconds.
 * The choice sets the ONE timer (Pick Five Timer); the single
 * timer button then starts and pauses it. The five choices are
 * hidden dashboard controls (`timer.set.<toolId>.<seconds>`,
 * minted by the Yippee heal in lib/sequence-repair) fired through
 * the normal dashboard trigger, so the same press works in
 * staging and on the live dashboard. The picker renders nothing
 * when the tool has no value buttons — it never invents a
 * control. It is always on the dashboard whenever the timer
 * tool exists (Jessica, 2026-12-20) — it used to appear only
 * while a question card was showing, so it vanished the moment
 * the last card cleared, and it is the only way to set the
 * value, so the host could not set it before calling a card
 * or between cards.
 *
 *  The Question/Clip toggle (Jessica, 2026-12-20) sits at the top
 *  of this area, above the value buttons: Question plays the timer
 *  video in the dynamite spot on the question card (the default),
 *  Clip plays it in the little timer screen on the clip card. The
 *  toggle fires the hidden `timer.target.<toolId>.<question|clip>`
 *  controls the Yippee heal mints; it renders only when those
 *  controls exist, so other projects never see it. The 30-second
 *  fallback stands when the host does not change the picker.
 *
 *  The toggle shows the timer's ACTUAL current target, not always
 *  Question (Jessica, 2026-12-20): pressing Clip moved the video
 *  to the clip card, but switching tabs and back showed Question
 *  selected again while the video stayed on the clip card — the
 *  buttons and the real timer location were out of sync. The
 *  dashboard passes the actual target in `target` when it knows
 *  it (staging passes the runtime timer's target), and the picker
 *  follows it. When no target is passed (the published dashboard,
 *  whose timer state lives on the server), the picker remembers
 *  the host's choice in this browser, so a remount shows the
 *  choice that was made. The passed target always wins over the
 *  memory: the real state is the truth, the memory is only a
 *  fallback for a dashboard that cannot see the state.
 */
export default function TimerValuePicker({ project, tool, onTrigger, target: actualTarget }: { project: Project; tool: GameTool; onTrigger: (control: ProjectEvent) => void | Promise<void>; target?: TimerVideoTarget }) {
  const [picked, setPicked] = useState<number | null>(null);
  const storageKey = `yippee-timer-target:${project.id}:${tool.id}`;
  const readStoredTarget = (): TimerVideoTarget => {
    try {
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey) : null;
      return stored === 'clip' || stored === 'question' ? stored : 'question';
    } catch { return 'question'; }
  };
  const [target, setTarget] = useState<TimerVideoTarget>(() => actualTarget ?? readStoredTarget());
  const [error, setError] = useState("");
  const saved = Number(tool.config.seconds) || 0;
  // The picker follows the timer's saved value: the picker sets
  // the value through the same timer.set controls, and the
  // dashboards persist each choice into the tool's saved
  // seconds — so the picker's selection always matches the
  // timer's value. (Hooks stay above the early return below, so
  // the effect runs on every render.)
  useEffect(() => { setPicked(null); }, [saved]);
  // The picker follows the timer's actual target when the dashboard
  // knows it, so the displayed toggle always matches where the
  // timer plays — including after a remount, when the local state
  // would otherwise reset to Question.
  useEffect(() => { if (actualTarget) setTarget(actualTarget); }, [actualTarget]);
  const controls = (project.controls || []).filter(c => TIMER_VALUE_CHOICES.some(seconds => c.action === `timer.set.${tool.id}.${seconds}`));
  const targetControls = (project.controls || []).filter(c => c.action === `timer.target.${tool.id}.question` || c.action === `timer.target.${tool.id}.clip`);
  if (!controls.length) return null;
  const active = picked ?? saved;
  return <section className="card-host timer-value-picker" aria-label={`${tool.name} timer value`}>
    {targetControls.length > 0 && <>
      <div role="group" aria-label="Timer location" style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        {(['question', 'clip'] as const).map(spot => {
          const control = targetControls.find(c => c.action === `timer.target.${tool.id}.${spot}`);
          if (!control) return null;
          return <button key={spot} type="button" aria-pressed={target === spot} aria-label={`Show the timer on the ${spot === 'question' ? 'question card' : 'clip card'}`} onClick={() => {
            setError(""); setTarget(spot);
            // Remember the choice in this browser when the dashboard
            // cannot pass the actual target (published): a remount
            // then shows the choice that was made, not Question.
            if (!actualTarget) { try { window.localStorage.setItem(storageKey, spot); } catch {} }
            try {
              const result = onTrigger(control);
              if (result && typeof (result as Promise<void>).catch === "function") void (result as Promise<void>).catch(e => setError(e instanceof Error ? e.message : "Could not set the timer location."));
            } catch (e) { setError(e instanceof Error ? e.message : "Could not set the timer location."); }
          }} style={{ flex: "1 1 0", fontWeight: target === spot ? 900 : 400, padding: "10px 0" }}>{spot === 'question' ? 'Question' : 'Clip'}</button>;
        })}
      </div>
      <p>Question plays the timer on the question card; Clip plays it on the clip card.</p>
    </>}
    <h3>Timer value</h3>
    <p>Choose how long the timer runs for this question. The timer button starts and pauses it.</p>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {TIMER_VALUE_CHOICES.map(seconds => {
        const control = controls.find(c => c.action === `timer.set.${tool.id}.${seconds}`);
        if (!control) return null;
        return <button key={seconds} type="button" aria-pressed={active === seconds} aria-label={`Set the timer to ${seconds} seconds`} onClick={() => {
          setError(""); setPicked(seconds);
          try {
            const result = onTrigger(control);
            if (result && typeof (result as Promise<void>).catch === "function") void (result as Promise<void>).catch(e => setError(e instanceof Error ? e.message : "Could not set the timer value."));
          } catch (e) { setError(e instanceof Error ? e.message : "Could not set the timer value."); }
        }} style={{ flex: "1 1 0", fontWeight: active === seconds ? 900 : 400, padding: "10px 0" }}>{seconds} sec</button>;
      })}
    </div>
    <p aria-live="polite">{active ? `Timer set to ${active} seconds.` : "No timer value chosen yet."}</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
