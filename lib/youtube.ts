export type YouTubePlacement = { x: number; y: number; width: number; height: number };
export type YouTubeVideo = { id: string; title: string; channel: string; thumbnail: string; durationSeconds?: number | null; live?: boolean };
// The YouTube frame (1920x1080) and the bow sticker are a package with the
// clip: the frame only ever shows while a clip is playing, and the bow
// sticker is the only thing that ever sits on top of the clip — it hides
// the movie clip titles. Neither is ever an always-on overlay layer.
export const YOUTUBE_FRAME_ART = "/game-art/yippee-ki-yay-youtube-frame.png";
export const YOUTUBE_BOW_STICKER_ART = "/game-art/die-hard-gift-bow-sticker.png";
/** The frame and the bow sticker are a package with the clip — they
 *  render only while a clip plays, via the YouTube overlay player.
 *  They are never always-on overlay layers: a placed copy of either
 *  in the project must not render as a standing layer asset, or the
 *  frame sits on the overlay before any clip is pushed and after it
 *  is stopped (staging test, 2026-12-17). */
export function isYoutubePackageArt(url: unknown): boolean {
  return typeof url === "string" && (url === YOUTUBE_FRAME_ART || url === YOUTUBE_BOW_STICKER_ART || url.endsWith("/yippee-ki-yay-youtube-frame.png") || url.endsWith("/die-hard-gift-bow-sticker.png"));
}
// Bow sticker placement, as percentages of the clip box on the overlay.
// Default sits bottom-left of the clip, where YouTube puts the video title.
// The bow is 1434x856, so a 32%-wide sticker is ~34% tall on a 16:9 clip.
export type YouTubeSticker = { x: number; y: number; width: number; height: number };
export const defaultYoutubeSticker: YouTubeSticker = { x: 1, y: 64, width: 32, height: 34 };
export function safeYoutubeSticker(value: unknown): YouTubeSticker {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const number = (key: keyof YouTubeSticker, minimum: number, maximum: number) => {
    const n = Number(input[key] ?? defaultYoutubeSticker[key]);
    return Number.isFinite(n) ? Math.max(minimum, Math.min(maximum, n)) : defaultYoutubeSticker[key];
  };
  const width = number("width", 5, 100), height = number("height", 5, 100);
  return { width, height, x: number("x", 0, 100-width), y: number("y", 0, 100-height) };
}
export type YouTubeState = {
  action: "play" | "pause" | "resume" | "stop"; videoId: string; title: string;
  start: number; end: number | null; position: number; at: number; volume: number;
  placement: YouTubePlacement; playbackId: string; durationSeconds?: number | null; startMuted?: boolean;
  // The host's "Enable audio on overlay" request (Jessica,
  // 2026-12-17 20:18): a timestamp the overlay player watches for.
  // A fresh value means "try sound now" — the player attempts the
  // unmute and, if the browser refuses it by pausing the clip,
  // restores muted playback at once instead of freezing the show.
  unmuteRequestedAt?: number;
  // The bow sticker, placed on the dashboard before the clip reaches the
  // overlay. Undefined means the default bottom-left sticker; null means
  // no sticker. A clip never reaches the overlay without its sticker.
  sticker?: YouTubeSticker | null;
  // Reusable YouTube Clip Card (Jessica, 2026-12-18): when `card` is
  // present this state is the staged Clip Card, not a one-off clip —
  // the complete card (permanent frame/video-frame/bow + current clip)
  // travels in the state so the overlay needs nothing else.
  // `backstage` means the card is prepared on the overlay but
  // invisible: the live content stays up until the host displays it.
  // A displayed card (backstage false) hides the background; a
  // backstage one does not.
  card?: YouTubeClipCard;
  backstage?: boolean;
};
export function youtubeDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);
  if (!match || !match.slice(1).some(Boolean)) return null;
  const seconds = Number(match[1] || 0)*86400 + Number(match[2] || 0)*3600 + Number(match[3] || 0)*60 + Number(match[4] || 0);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}
export function formatYoutubeDuration(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return "Length unavailable";
  const total = Math.floor(value), hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60), seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}` : `${minutes}:${String(seconds).padStart(2,"0")}`;
}
export const youtubePlacement: YouTubePlacement = { x: 10, y: 20, width: 80, height: 60 };
export function youtubeId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const id = host === "youtu.be" ? url.pathname.slice(1).split("/")[0]
      : ["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(host)
        ? url.pathname === "/watch" ? url.searchParams.get("v") : /^\/(embed|shorts)\//.test(url.pathname) ? url.pathname.split("/")[2] : null
        : null;
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}
export function clipTime(value: string): number | null {
  if (!value.trim()) return 0;
  if (!/^\d+(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(value.trim())) return null;
  return value.trim().split(":").reduce((total, part) => total * 60 + Number(part), 0);
}
export function youtubePosition(state: YouTubeState, now = Date.now()): number {
  const position = state.position + (state.action === "play" || state.action === "resume" ? Math.max(0, now - state.at) / 1000 : 0);
  return state.end === null ? position : Math.min(state.end, position);
}
export function safeYoutubePlacement(value: unknown): YouTubePlacement {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const number = (key: keyof YouTubePlacement, minimum: number, maximum: number) => {
    const n = Number(input[key] ?? youtubePlacement[key]);
    return Number.isFinite(n) ? Math.max(minimum, Math.min(maximum, n)) : youtubePlacement[key];
  };
  const width = number("width", 20, 100), height = number("height", 20, 100);
  return { width, height, x: number("x", 0, 100-width), y: number("y", 0, 100-height) };
}

// ---------------------------------------------------------------------------
// Reusable YouTube Clip Card (Jessica, 2026-12-18).
//
// One permanent card/template. The card (frame, video-frame box, red bow
// sticker, button) stays the same between rounds; only the current clip
// (the YouTube video and its adjustments) is replaced. The dashboard
// prepares the card; the live overlay displays only the completed card.
// The card is designed in a fixed 1280x720 coordinate space and scales
// as one object to fill the 1920x1080 overlay — positions are stored
// in card px and rendered as % of the card, so the dashboard preview
// and the live overlay share one coordinate system and nothing is
// recalculated or repositioned on the live transition.
// ---------------------------------------------------------------------------

export const YOUTUBE_CLIP_CARD_ID = "youtube-clip-card-1";
export const YOUTUBE_CLIP_CARD_BUTTON_ID = "youtube-clip-card-1-button";
export const YOUTUBE_CLIP_CARD_WIDTH = 1280;
export const YOUTUBE_CLIP_CARD_HEIGHT = 720;
/** The clip card's timer screen (Jessica, 2026-12-20): the little
 *  dark display at the bottom-right of the frame art, where the
 *  timer video plays when the toggle is Clip. Measured from the
 *  new art (numbers removed): 1344x756 art x 918–1057, y 680–732
 *  → 1280x720 card px x 874–1007, y 648–697. The timer video
 *  renders inside this box with objectFit contain — the clip-card
 *  video (1224x224) is wider than the screen, so it letterboxes
 *  on black, invisible against the dark screen, and never spills
 *  past the screen or distorts. The scoreboard never rides here:
 *  only the timer video sits in this box. */
export const YOUTUBE_CLIP_CARD_TIMER_BOX: YouTubeClipCardBox = { x: 874, y: 648, width: 132, height: 50 };
export const DEFAULT_CLIP_DURATION_SECONDS = 30;

export type YouTubeClipFit = "contain" | "cover";
/** A box in the card's 1280x720 coordinate space (pixels). */
export type YouTubeClipCardBox = { x: number; y: number; width: number; height: number };
export type YouTubeClipCurrent = {
  videoId: string; title: string;
  startSeconds: number; durationSeconds: number;
  fit: YouTubeClipFit; scale: number; offsetX: number; offsetY: number;
  volume: number; muted: boolean;
};
export type YouTubeClipCard = {
  cardId: typeof YOUTUBE_CLIP_CARD_ID;
  type: "youtube-clip-card";
  designSize: { width: 1280; height: 720 };
  permanentCard: {
    frame: { asset: string };
    videoFrame: YouTubeClipCardBox;
    sticker: { asset: string; x: number; y: number; width: number; height: number; zIndex: number; visible: boolean };
    buttonId: string;
  };
  currentClip: YouTubeClipCurrent | null;
};

/** The video-frame box for a new card, converted from the clip's
 *  existing overlay placement (the live look today, in % of the
 *  1920x1080 overlay) into card px — the card starts exactly where
 *  the clip already lands. */
export function defaultClipVideoFrame(placement?: YouTubePlacement): YouTubeClipCardBox {
  const p = safeYoutubePlacement(placement ?? youtubePlacement);
  return {
    x: Math.round(p.x / 100 * YOUTUBE_CLIP_CARD_WIDTH),
    y: Math.round(p.y / 100 * YOUTUBE_CLIP_CARD_HEIGHT),
    width: Math.round(p.width / 100 * YOUTUBE_CLIP_CARD_WIDTH),
    height: Math.round(p.height / 100 * YOUTUBE_CLIP_CARD_HEIGHT),
  };
}
/** The bow sticker for a new card, converted from the existing default
 *  sticker (% of the clip box) into card px relative to the video frame
 *  — it starts bottom-left of the video area, over the video title,
 *  exactly where it sits today. */
export function defaultClipSticker(videoFrame?: YouTubeClipCardBox): YouTubeClipCard["permanentCard"]["sticker"] {
  const frame = videoFrame ?? defaultClipVideoFrame();
  const s = defaultYoutubeSticker;
  return {
    asset: YOUTUBE_BOW_STICKER_ART,
    x: Math.round(frame.x + s.x / 100 * frame.width),
    y: Math.round(frame.y + s.y / 100 * frame.height),
    width: Math.round(s.width / 100 * frame.width),
    height: Math.round(s.height / 100 * frame.height),
    zIndex: 20, visible: true,
  };
}
export function defaultYoutubeClipCard(placement?: YouTubePlacement): YouTubeClipCard {
  const videoFrame = defaultClipVideoFrame(placement);
  return {
    cardId: YOUTUBE_CLIP_CARD_ID,
    type: "youtube-clip-card",
    designSize: { width: YOUTUBE_CLIP_CARD_WIDTH, height: YOUTUBE_CLIP_CARD_HEIGHT },
    permanentCard: {
      frame: { asset: YOUTUBE_FRAME_ART },
      videoFrame,
      sticker: defaultClipSticker(videoFrame),
      buttonId: YOUTUBE_CLIP_CARD_BUTTON_ID,
    },
    currentClip: null,
  };
}
function clipCardNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(minimum, Math.min(maximum, n)) : fallback;
}
export function safeClipCardBox(value: unknown, fallback: YouTubeClipCardBox): YouTubeClipCardBox {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const width = clipCardNumber(input.width, fallback.width, 20, YOUTUBE_CLIP_CARD_WIDTH);
  const height = clipCardNumber(input.height, fallback.height, 20, YOUTUBE_CLIP_CARD_HEIGHT);
  return {
    width, height,
    x: clipCardNumber(input.x, fallback.x, 0, YOUTUBE_CLIP_CARD_WIDTH - width),
    y: clipCardNumber(input.y, fallback.y, 0, YOUTUBE_CLIP_CARD_HEIGHT - height),
  };
}
function safeClipSticker(value: unknown, fallback: YouTubeClipCard["permanentCard"]["sticker"]): YouTubeClipCard["permanentCard"]["sticker"] {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const width = clipCardNumber(input.width, fallback.width, 5, YOUTUBE_CLIP_CARD_WIDTH);
  const height = clipCardNumber(input.height, fallback.height, 5, YOUTUBE_CLIP_CARD_HEIGHT);
  return {
    asset: YOUTUBE_BOW_STICKER_ART,
    width, height,
    x: clipCardNumber(input.x, fallback.x, 0, YOUTUBE_CLIP_CARD_WIDTH - width),
    y: clipCardNumber(input.y, fallback.y, 0, YOUTUBE_CLIP_CARD_HEIGHT - height),
    zIndex: 20, visible: input.visible === false ? false : true,
  };
}
/** The current clip (the replaceable video and its adjustments) from
 *  untrusted input. Returns null when there is no valid video — a card
 *  with no valid clip is empty and must never be sent to the overlay. */
export function safeYoutubeClipCurrent(value: unknown): YouTubeClipCurrent | null {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const videoId = youtubeId(input.videoId);
  if (!videoId) return null;
  const fit = input.fit === "contain" ? "contain" : "cover";
  return {
    videoId,
    title: typeof input.title === "string" && input.title.trim() ? input.title.slice(0, 200) : "YouTube video",
    startSeconds: clipCardNumber(input.startSeconds ?? input.start, 0, 0, 86400),
    durationSeconds: clipCardNumber(input.durationSeconds, DEFAULT_CLIP_DURATION_SECONDS, 1, 86400),
    fit,
    scale: clipCardNumber(input.scale, 1, 0.5, 3),
    offsetX: clipCardNumber(input.offsetX, 0, -YOUTUBE_CLIP_CARD_WIDTH, YOUTUBE_CLIP_CARD_WIDTH),
    offsetY: clipCardNumber(input.offsetY, 0, -YOUTUBE_CLIP_CARD_HEIGHT, YOUTUBE_CLIP_CARD_HEIGHT),
    volume: clipCardNumber(input.volume, 50, 0, 100),
    muted: input.muted === undefined ? true : Boolean(input.muted),
  };
}
/** The pick defaults for the Yippee Ki Yay auto clip flow (Jessica,
 *  2026-12-30): when the wheel's drawn title auto-searches YouTube
 *  and the host picks a clip, the clip starts fitted to the card's
 *  frame with the WHOLE video inside it (contain — fitting it by
 *  hand during a live game takes too long), it is NOT muted (the
 *  clip's sound plays through the game's audio page like every
 *  other game sound), and it needs no timing setup: it starts at
 *  the beginning and plays its full length — the card model has no
 *  "play to the end" value, so the full length IS the video's own
 *  length when the search reported one. These are defaults, not
 *  locks: the host can still change the fit, the mute, the start
 *  second and the play length afterwards and have them honored.
 *  The bow is NOT part of this: placing and sizing the bow stays
 *  manual, exactly as it works today. Surfaces that do not opt
 *  into the auto flow keep the long-standing pick defaults
 *  (cover, muted, 30 seconds) in the Clip Card panel. */
export function autoClipPickDefaults(video: YouTubeVideo): Partial<YouTubeClipCurrent> {
  const length = typeof video.durationSeconds === "number" && Number.isFinite(video.durationSeconds) && video.durationSeconds > 0
    ? Math.max(1, Math.floor(video.durationSeconds))
    : DEFAULT_CLIP_DURATION_SECONDS;
  return { fit: "contain", muted: false, startSeconds: 0, durationSeconds: length };
}
/** The whole staged card from untrusted input. The permanent frame and
 *  bow assets are forced to the known package art — no arbitrary URL
 *  ever reaches the overlay. A creator-chosen video frame or sticker
 *  position/size is kept; anything out of bounds is clamped into the
 *  card. Returns null when the shape is not a Clip Card at all. */
export function safeYoutubeClipCard(value: unknown, fallback?: YouTubeClipCard): YouTubeClipCard | null {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  if (input.cardId !== YOUTUBE_CLIP_CARD_ID) return null;
  const base = fallback ?? defaultYoutubeClipCard();
  const permanent = input.permanentCard && typeof input.permanentCard === "object" ? input.permanentCard as Record<string, unknown> : {};
  const videoFrame = safeClipCardBox(permanent.videoFrame, base.permanentCard.videoFrame);
  return {
    cardId: YOUTUBE_CLIP_CARD_ID,
    type: "youtube-clip-card",
    designSize: { width: YOUTUBE_CLIP_CARD_WIDTH, height: YOUTUBE_CLIP_CARD_HEIGHT },
    permanentCard: {
      frame: { asset: YOUTUBE_FRAME_ART },
      videoFrame,
      sticker: safeClipSticker(permanent.sticker, base.permanentCard.sticker),
      buttonId: YOUTUBE_CLIP_CARD_BUTTON_ID,
    },
    currentClip: safeYoutubeClipCurrent(input.currentClip),
  };
}
/** A card box (px in the 1280x720 card space) as a placement (% of the
 *  card) — the shape YouTubePlacementEditor drags. */
export function clipCardBoxToPlacement(box: YouTubeClipCardBox): YouTubePlacement {
  return {
    x: box.x / YOUTUBE_CLIP_CARD_WIDTH * 100,
    y: box.y / YOUTUBE_CLIP_CARD_HEIGHT * 100,
    width: box.width / YOUTUBE_CLIP_CARD_WIDTH * 100,
    height: box.height / YOUTUBE_CLIP_CARD_HEIGHT * 100,
  };
}
/** A placement (% of the card) back to a card box, clamped inside the
 *  1280x720 card. */
export function clipCardPlacementToBox(p: YouTubePlacement, fallback: YouTubeClipCardBox): YouTubeClipCardBox {
  return safeClipCardBox({
    x: p.x / 100 * YOUTUBE_CLIP_CARD_WIDTH,
    y: p.y / 100 * YOUTUBE_CLIP_CARD_HEIGHT,
    width: p.width / 100 * YOUTUBE_CLIP_CARD_WIDTH,
    height: p.height / 100 * YOUTUBE_CLIP_CARD_HEIGHT,
  }, fallback);
}
/** The rect (in card px, absolute within the 1280x720 card) the video
 *  element occupies inside the video-frame box. `contain` fits the
 *  16:9 video inside the box; `cover` fills the box and crops the
 *  overflow (the box has overflow:hidden). `scale` zooms about the
 *  box center; `offsetX`/`offsetY` then shift the video — the crop
 *  window / focal position. Pure: the dashboard preview and the live
 *  overlay use the same numbers, so what the host stages is what the
 *  audience sees. */
export function clipVideoRect(frame: YouTubeClipCardBox, fit: YouTubeClipFit, scale: number, offsetX: number, offsetY: number): YouTubeClipCardBox {
  const videoAspect = 16 / 9;
  const boxAspect = frame.width / Math.max(1, frame.height);
  let width: number, height: number;
  if (fit === "contain") {
    if (boxAspect >= videoAspect) { height = frame.height; width = height * videoAspect; }
    else { width = frame.width; height = width / videoAspect; }
  } else {
    if (boxAspect >= videoAspect) { width = frame.width; height = width / videoAspect; }
    else { height = frame.height; width = height * videoAspect; }
  }
  const s = Number.isFinite(scale) && scale > 0 ? Math.min(3, Math.max(0.5, scale)) : 1;
  width *= s; height *= s;
  const cx = frame.x + frame.width / 2 + (Number.isFinite(offsetX) ? offsetX : 0);
  const cy = frame.y + frame.height / 2 + (Number.isFinite(offsetY) ? offsetY : 0);
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}
/** The card's runtime state, derived from the live (or draft) YouTube
 *  state alone — no local counter, so it survives reloads and new
 *  tabs. `staged` is the prepared card waiting backstage (and the
 *  hidden card after a hide — the two behave identically: the next
 *  press displays it). `held` is the card still up, paused, after its
 *  configured duration elapsed. */
export type YouTubeClipCardRuntime = "empty" | "staged" | "displayed" | "playing" | "held";
export function clipCardRuntime(state: YouTubeState | null): YouTubeClipCardRuntime {
  if (!state || !state.card || state.card.cardId !== YOUTUBE_CLIP_CARD_ID || state.action === "stop") return "empty";
  if (state.backstage) return "staged";
  if (state.action === "play" || state.action === "resume") return "playing";
  if (state.end !== null && state.position >= state.end) return "held";
  return "displayed";
}
/** The next step of the card's two-press cycle for a runtime state:
 *  display the staged card (and play it — the clip starts the moment
 *  the card appears, Jessica 2026-12-20 16:03 CST), hide the
 *  displayed, playing or held card. There is no separate play press:
 *  the button shows the card, and the next press hides it. Empty has
 *  no next step — the card must be staged first. A displayed card
 *  that is paused (the host paused it from the monitor, or the
 *  browser paused it) still hides on the next press — the button is
 *  show/hide only, never a resume. */
export function clipCardNextAction(runtime: YouTubeClipCardRuntime): "display" | "hide" | null {
  if (runtime === "staged") return "display";
  if (runtime === "displayed" || runtime === "playing" || runtime === "held") return "hide";
  return null;
}

/** The two dashboard step actions for the Clip Card button (Jessica,
 *  2026-12-20 15:56–16:03 CST, and the two-press cycle locked
 *  2026-12-20 17:41 CST): the button's live chain used to point at
 *  the Yippee drop video's play/stop controls, so pressing it
 *  replayed the drop video instead of showing the staged clip card.
 *  These are the canonical steps — display the staged card (and play
 *  it: the clip starts the moment the card appears) and hide it —
 *  and the heal rewrites the button's chain to hidden controls
 *  carrying exactly these actions, so the saved wiring can never
 *  play the drop video again. They are dashboard commands, not
 *  runtime runs: the dashboards translate them into the YouTube
 *  display/hide command for the live card state.
 *
 *  The play action (youtube.clip.play) is NOT a step any more: the
 *  2026-12-20 17:35 deploy re-check found press 2 starting playback
 *  instead of hiding the card, which is not the spec — the card
 *  appears full screen and the next press hides it. The play command
 *  is kept below only so a stale step from a chain healed before
 *  this change still resumes instead of erroring; a chain healed to
 *  the two steps never fires it. */
export const YOUTUBE_CLIP_CARD_DISPLAY_ACTION = "youtube.clip.display";
export const YOUTUBE_CLIP_CARD_PLAY_ACTION = "youtube.clip.play";
export const YOUTUBE_CLIP_CARD_HIDE_ACTION = "youtube.clip.hide";
export const YOUTUBE_CLIP_CARD_STEP_ACTIONS = [YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION] as const;
export type YoutubeClipCardStepAction = typeof YOUTUBE_CLIP_CARD_STEP_ACTIONS[number];

/** The YouTube command a single Clip Card step action sends — the
 *  step's own action, so a fired step never needs the live state:
 *  display and hide act on the prepared card the server holds (the
 *  client sends only the card id), and play resumes it. The play
 *  translation is retained only for a stale step from a chain healed
 *  before the two-press cycle — a healed chain never fires it. */
export function clipCardStepCommand(action: string): Record<string, unknown> | null {
  if (action === YOUTUBE_CLIP_CARD_DISPLAY_ACTION) return { action: "display", cardId: YOUTUBE_CLIP_CARD_ID, region: "US" };
  if (action === YOUTUBE_CLIP_CARD_PLAY_ACTION) return { action: "resume" };
  if (action === YOUTUBE_CLIP_CARD_HIDE_ACTION) return { action: "hide", cardId: YOUTUBE_CLIP_CARD_ID, region: "US" };
  return null;
}

/** The YouTube command for the Clip Card button's next press, derived
 *  from the LIVE card state (the panel's removed cycle() did exactly
 *  this): display the staged card — and play it, so the clip starts
 *  the moment the card appears — or hide the displayed, playing or
 *  held card. There is no separate play press: press 1 shows the
 *  card full screen over the background, press 2 hides it (Jessica,
 *  2026-12-20 16:03 CST). Empty (nothing staged) has no command —
 *  the host stages a clip first. The card appears full screen over
 *  the background and stays up until the hide press; it never hides
 *  on its own. */
export function clipCardCycleCommand(state: YouTubeState | null, region = "US"): Record<string, unknown> | null {
  const next = clipCardNextAction(clipCardRuntime(state));
  if (next === "display") return { action: "display", cardId: YOUTUBE_CLIP_CARD_ID, region };
  if (next === "hide") return { action: "hide", cardId: YOUTUBE_CLIP_CARD_ID, region };
  return null;
}
