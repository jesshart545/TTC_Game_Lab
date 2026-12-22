// The overlay audio unlock (Jessica, 2026-12-22): audio from the
// dashboard was not reaching the overlay until the overlay page
// itself was clicked. The dashboard-to-overlay channel works —
// visuals always respond — but the browser's autoplay policy blocks
// sound on a page that has never had a user gesture, and the
// published overlay (an OBS browser source) gets no click.
//
// The browser's autoplay policy (Chrome): muted autoplay is always
// allowed; autoplay with sound needs a user gesture on the page, a
// high Media Engagement Index for the site, or an installed site. A
// play() with sound and no gesture rejects with NotAllowedError.
// And unmuting a muted-autoplaying element programmatically WITHOUT
// a gesture makes the browser pause it — so there is NO code-only
// way to make a fresh overlay page play sound. Do not invent a
// bypass: this helper does NOT bypass the policy, and no code here
// can. What it does is the strongest the code can do:
//
//   - Try with sound first. If that is blocked, fall back to muted
//     playback (when the caller allows it) so the VISUALS keep
//     playing and the element's position keeps moving, and report
//     'muted' so the caller keeps retrying with sound — and the
//     overlay's gesture listeners can unmute it the moment the
//     overlay is clicked. If even muted playback is blocked, report
//     'blocked' and the element stays paused.
//   - Callers retry persistently, so the sound starts the instant
//     the overlay is unlocked — no trigger is ever lost.
//
// Audio-only callers (soundboard pads, DJ deck) pass
// allowMutedFallback=false: a pad or a song played muted is silence
// the audience never gets back, so the element stays paused and the
// retry keeps attempting with sound instead of spending the moment
// silently. Video callers pass true (the default): the audience
// still sees the picture while the sound is blocked.
//
// The host's part (what the code cannot do): the overlay page needs
// ONE click (or key press) before the show to unlock sound — click
// the overlay window once, or use Interact on the OBS browser
// source. After that one gesture, every dashboard sound plays.
// The dashboard's "Test overlay sound" button (SoundBoardHostPanel)
// lets the host verify this before going live.

export type AudioUnlockResult = "sounded" | "muted" | "blocked";

/** Attempt to play a media element WITH sound. Returns 'sounded'
 *  when it is playing audibly, 'muted' when it is playing silently
 *  (visuals/position moving, no sound — only when the caller allows
 *  the muted fallback), and 'blocked' when it could not play at all.
 *  Never shows any UI and never invents a gesture. */
export async function playWithSound(el: HTMLMediaElement, allowMutedFallback = true): Promise<AudioUnlockResult> {
  // Already playing: report the actual state, so a retry never
  // mistakes a muted playback for sound.
  if (!el.paused) return el.muted ? (allowMutedFallback ? "muted" : "blocked") : "sounded";
  el.muted = false;
  try {
    await el.play();
    return el.muted ? (allowMutedFallback ? "muted" : "blocked") : "sounded";
  } catch {
    if (!allowMutedFallback) return "blocked";
    el.muted = true;
    try {
      await el.play();
      return "muted";
    } catch {
      return "blocked";
    }
  }
}
