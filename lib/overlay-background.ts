import type { YouTubeState } from "./youtube";
import type { Project } from "./project";
import { isOverlayCardShowing, type CardState } from "./question-cards";

/** Whether a YouTube clip card is currently up on the overlay. This
 *  is the same active check YouTubeOverlayPlayer renders from: a
 *  clip that is playing, paused (its frame is still up) or resumed
 *  counts; a stopped clip does not, and a clip whose position has
 *  reached its end does not. A clip that ends clears its state on
 *  the overlay page (onStatus "ended"), so the background comes
 *  back either way. A Clip Card prepared backstage is NOT showing —
 *  the live content stays up while the next card is prepared — but
 *  a displayed card still counts even once its configured duration
 *  has elapsed and the video is paused, because the card stays up
 *  until the host hides it. */
export function youtubeClipShowing(state: YouTubeState | null): boolean {
  if (!state || state.action === "stop" || state.backstage) return false;
  if (state.card) return true;
  return state.end === null || state.position < state.end;
}

/** Whether the overlay's main background (the looping backdrop
 *  asset and its backdrop text) is hidden right now (Defect 1,
 *  Jessica 2026-12-17 21:20 CST): when a pull is triggered the
 *  question card replaces the background, and when the card is
 *  hidden or a clip ends the overlay reverts to the animated
 *  background. In background-only mode the card is never rendered,
 *  so the background always shows. */
export function overlayBackgroundHidden(project: Project, states: Record<string, CardState>, youtubeState: YouTubeState | null, backgroundOnly: boolean, now = Date.now()): boolean {
  if (backgroundOnly) return false;
  return isOverlayCardShowing(project, states, now) || youtubeClipShowing(youtubeState);
}
