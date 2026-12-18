/**
 * Dashboard-first failure alerts (Jessica, 2026-12-17 20:45 CST):
 * "if those failures are appearing at audience level and not at the
 * dashboard level 1st then the failing fails to alert the only one
 * who has in control and the person isnt watching the movie that
 * person is working in the dashboard."
 *
 * A failure must alert the HOST on the DASHBOARD first — the host is
 * working in the dashboard, not watching the overlay. And a failure
 * must NOT be pushed to the overlay (Jessica, 2026-12-17 20:46 CST):
 * pushing it there "does nothing to solve the problem" — the audience
 * cannot fix it and the host never sees it. So the overlay reverts
 * to the animated background (or shows nothing) and the failure is
 * surfaced ONLY on the dashboard, where the host can act on it.
 *
 * This module is pure: it builds the alert the host sees (what
 * failed, which tool, what to do) and classifies the errors the
 * live server already throws into those alerts. Storage and the
 * dashboard panel live in lib/live-alerts-server.ts and
 * components/LiveAlertsPanel.tsx. No dollar signs anywhere in the
 * copy: amounts are never part of an alert.
 */

export type LiveAlertKind = "draw" | "wheel" | "audio" | "asset" | "youtube" | "sequence";

export type LiveAlert = {
  id?: number;
  kind: LiveAlertKind;
  /** The tool the failure belongs to, when it belongs to one. */
  toolId?: string;
  /** The tool's name as the host knows it. */
  toolName?: string;
  /** Plain-language what-failed line the host reads. */
  message: string;
  /** Plain-language what-to-do line. Never invents a fix. */
  resolve: string;
  /** Epoch ms the failure was recorded. */
  at?: number;
  /** Epoch ms the host dismissed it, or it cleared on its own. */
  clearedAt?: string | null;
  /** Derived live from the latest player feedback (YouTube), not a
   *  stored row: it clears on its own when playback recovers, so the
   *  host never dismisses it by hand. */
  derived?: boolean;
};

export const LIVE_ALERT_KINDS: LiveAlertKind[] = ["draw", "wheel", "audio", "asset", "youtube", "sequence"];

const clean = (value: unknown, max = 300): string =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function liveAlert(input: {
  kind: LiveAlertKind;
  toolId?: string;
  toolName?: string;
  message: string;
  resolve: string;
  at?: number;
}): LiveAlert | null {
  const message = clean(input.message);
  const resolve = clean(input.resolve);
  if (!LIVE_ALERT_KINDS.includes(input.kind) || !message || !resolve) return null;
  return {
    kind: input.kind,
    toolId: clean(input.toolId, 200) || undefined,
    toolName: clean(input.toolName, 200) || undefined,
    message,
    resolve,
    at: typeof input.at === "number" && Number.isFinite(input.at) ? input.at : Date.now(),
  };
}

/** The overlay stayed clean: every alert resolve line says so in
 *  plain words, so the host knows the audience saw the background,
 *  not the failure. */
const OVERLAY_CLEAN = "The overlay stayed on the animated background — the audience saw nothing wrong.";

/** A draw that produced nothing (empty pool, no unused question,
 *  no unused card or image). The card never shows, so the host is
 *  told what to refill instead of seeing a blank card. */
export function drawFailureAlert(toolName: string, detail = ""): LiveAlert {
  const tool = clean(toolName, 200) || "This card system";
  const reason = clean(detail, 200);
  return liveAlert({
    kind: "draw",
    toolName: tool,
    message: `${tool} draw failed${reason ? ` — ${reason}` : ""}. No card went out.`,
    resolve: `Add questions or cards to ${tool} in the builder, then draw again. ${OVERLAY_CLEAN}`,
  })!;
}

/** A wheel spun live whose disc artwork does not resolve to a real
 *  asset: the wheel is unfinished (the publish guard,
 *  lib/build-readiness.ts). The spin still runs on the standard
 *  design — stopping the show mid-spin would be worse — but the
 *  host is told the disc is missing so it can be generated. */
export function wheelMissingArtAlert(toolName: string): LiveAlert {
  const tool = clean(toolName, 200) || "The wheel";
  return liveAlert({
    kind: "wheel",
    toolName: tool,
    message: `${tool} spun without its own disc artwork — the wheel is unfinished.`,
    resolve: `Generate the wheel's own disc artwork in the builder before the next show. The spin still ran on the standard wheel design. ${OVERLAY_CLEAN}`,
  })!;
}

/** Audio the audience cannot hear: autoplay blocked, a clip muted,
 *  a deck or sound-board pad that would not play. */
export function audioBlockedAlert(toolName: string, detail = ""): LiveAlert {
  const tool = clean(toolName, 200) || "Audio";
  const reason = clean(detail, 200);
  return liveAlert({
    kind: "audio",
    toolName: tool,
    message: `${tool} audio is not reaching the audience${reason ? ` — ${reason}` : ""}.`,
    resolve: `Press Play again on this dashboard — the overlay retries the sound each time it is started. If it stays silent, the browser on the overlay machine is blocking sound for this site; allow sound for the site there. ${OVERLAY_CLEAN}`,
  })!;
}

/** A required asset that is missing or would not load: a frame
 *  image, a wheel disc, a clip, a card background. */
export function assetMissingAlert(toolName: string, assetName: string): LiveAlert {
  const tool = clean(toolName, 200) || "This tool";
  const asset = clean(assetName, 200) || "A required file";
  return liveAlert({
    kind: "asset",
    toolName: tool,
    message: `${asset} could not be loaded for ${tool}.`,
    resolve: `Re-upload ${asset} in Workshop and publish again. ${OVERLAY_CLEAN}`,
  })!;
}

/** A YouTube clip that failed, stalled, or timed out on the overlay,
 *  or that is playing muted because the browser blocked its sound. */
export function youtubeFailureAlert(toolName: string, detail: string): LiveAlert {
  const tool = clean(toolName, 200) || "YouTube";
  const reason = clean(detail, 200) || "The video could not play.";
  return liveAlert({
    kind: "youtube",
    toolName: tool,
    message: `${tool}: ${reason}`,
    resolve: `Choose another video on this dashboard, or retry this one. ${OVERLAY_CLEAN}`,
  })!;
}

/** A sequence step that broke mid-run: the rest of the sequence
 *  never ran, so the host is told which step stopped it. */
export function sequenceFailureAlert(label: string, detail = ""): LiveAlert {
  const name = clean(label, 200) || "A sequence";
  const reason = clean(detail, 200);
  return liveAlert({
    kind: "sequence",
    message: `${name} stopped partway${reason ? ` — ${reason}` : ""}.`,
    resolve: `Press the control again for the next step, or run the remaining steps one at a time. ${OVERLAY_CLEAN}`,
  })!;
}

/**
 * Classify a card-server error into the dashboard alert for it.
 * card-server throws plain-language errors for every draw failure
 * (empty pool, no unused questions, no unused images/cards, no
 * picked entry, a draw attempted while a card is still showing);
 * the draw failures are the ones that must alert, because the host
 * pressed a draw and nothing went out. Returns null for errors that
 * are not draw failures (a version conflict, a missing tool).
 */
export function alertForCardError(toolName: string, error: unknown): LiveAlert | null {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/No unused questions remain/i.test(message))
    return drawFailureAlert(toolName, "no unused questions remain in the pool");
  if (/No unused (images|cards) remain/i.test(message))
    return drawFailureAlert(toolName, "no unused items remain in the pool");
  if (/Choose an image pool|Connect a saved card list/i.test(message))
    return drawFailureAlert(toolName, "no card list or image pool is connected");
  if (/Choose a question pool|choose a question pool/i.test(message))
    return drawFailureAlert(toolName, "no question pool is connected");
  if (/No question could be drawn/i.test(message))
    return drawFailureAlert(toolName, "the pool is empty");
  if (/Choose an entry from this picker first/i.test(message))
    return drawFailureAlert(toolName, "no entry was chosen to show");
  return null;
}

/**
 * Classify a live-route control error into the dashboard alert for
 * it. The draw-family errors (empty trivia-list pool, no wheel
 * choices, no Plinko slots, a trivia cell with no question) are the
 * ones that must alert: the host pressed a control and nothing went
 * out to the overlay.
 */
export function alertForControlError(toolName: string, error: unknown): LiveAlert | null {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/Add questions to .* first/i.test(message))
    return drawFailureAlert(toolName, "the question pool is empty");
  if (/That trivia cell has no question to show/i.test(message))
    return drawFailureAlert(toolName, "that trivia cell has no question to show");
  if (/Add choices before spinning or picking/i.test(message))
    return drawFailureAlert(toolName, "no choices to spin or pick from");
  if (/Add prize slots to the Plinko board first/i.test(message))
    return drawFailureAlert(toolName, "no prize slots on the board");
  if (/Add items with prices to Cliffhanger first/i.test(message))
    return drawFailureAlert(toolName, "no items with prices");
  if (/Add at least 2 cards to Higher or Lower first/i.test(message))
    return drawFailureAlert(toolName, "fewer than 2 cards");
  if (/Draw a card first/i.test(message))
    return drawFailureAlert(toolName, "no card has been drawn yet");
  if (/Choose a valid video, clip range and volume/i.test(message))
    return youtubeFailureAlert(toolName, "the video, clip range, or volume was not valid");
  if (/Choose clip times within the video's length/i.test(message))
    return youtubeFailureAlert(toolName, "the clip times are outside the video's length");
  return null;
}

/** Two alerts are the same failure when they agree on kind, tool,
 *  and message — a repeated press of the same broken draw is one
 *  alert, not a flood. */
export function sameLiveAlert(a: LiveAlert, b: LiveAlert): boolean {
  return a.kind === b.kind && (a.toolId || "") === (b.toolId || "") && a.message === b.message;
}

/**
 * Merge freshly recorded alerts into the open list the dashboard
 * shows: identical failures collapse into one line (the newest
 * wording and time lead), newest first, capped so a broken tool
 * pressed all night cannot flood the banner.
 */
export function mergeLiveAlerts(existing: LiveAlert[], incoming: LiveAlert[], cap = 20): LiveAlert[] {
  const merged = [...existing];
  for (const alert of incoming) {
    const at = merged.findIndex(other => sameLiveAlert(other, alert));
    if (at >= 0) merged[at] = { ...alert, id: merged[at].id ?? alert.id };
    else merged.push(alert);
  }
  return merged
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    .slice(0, cap);
}
