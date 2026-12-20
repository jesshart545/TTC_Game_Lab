"use client";
import { useEffect, useState } from "react";
import type { GameTool, Project, ProjectEvent } from "../lib/project";
import { TIMER_VALUE_CHOICES } from "../lib/timer-controls";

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
 */
export default function TimerValuePicker({ project, tool, onTrigger }: { project: Project; tool: GameTool; onTrigger: (control: ProjectEvent) => void | Promise<void> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState("");
  const saved = Number(tool.config.seconds) || 0;
  // The picker follows the timer's saved value: the picker sets
  // the value through the same timer.set controls, and the
  // dashboards persist each choice into the tool's saved
  // seconds — so the picker's selection always matches the
  // timer's value. (Hooks stay above the early return below, so
  // the effect runs on every render.)
  useEffect(() => { setPicked(null); }, [saved]);
  const controls = (project.controls || []).filter(c => TIMER_VALUE_CHOICES.some(seconds => c.action === `timer.set.${tool.id}.${seconds}`));
  if (!controls.length) return null;
  const active = picked ?? saved;
  return <section className="card-host timer-value-picker" aria-label={`${tool.name} timer value`}>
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
