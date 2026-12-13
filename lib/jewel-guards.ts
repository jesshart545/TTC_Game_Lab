/**
 * Jewel's locked build-chat rules (Jessica, 2026-12-13) — mechanical
 * guards, not just prompt words. A note in a spec file is not a lock:
 * these helpers are the code that enforces the rules, and
 * tests/jewel-template-lock.cjs proves each one and fails if the
 * behavior breaks.
 *
 * The rules:
 * 1. OPENING SCRIPT — Jewel's first message in every build chat is the
 *    verbatim script below, with her understanding of the creator's
 *    idea stated where the script says "Here's what I understand".
 *    The script's one variable word is the build noun, and it follows
 *    the kind: "game" for a gameshow or game night, "show" for a talk
 *    show or a radio show, "class" for a classroom. A talk show must
 *    never open with "your game build" (Jessica, 2026-12-13 — the
 *    live check caught the leak).
 * 2. NO-"NO" = GO — for a brand new user, if Jewel states her
 *    understanding and the user does NOT say no, that IS the
 *    move-forward. Never stall waiting for the literal word "yes".
 *    A "no" still stops her.
 * 3. LIBRARY ONLY — everything Jewel builds in Imagine and Create is
 *    filed in the Library only, after the creator approves it. Never
 *    staged, never placed on the overlay or dashboard, and Jewel must
 *    never move the user to staging or mention staging until the
 *    creator clearly says they are finished with media, in their own
 *    words.
 * 4. WORDS MATCH THE PAGE — the page applies Jewel's prepared changes
 *    as soon as her reply arrives, so she must never say a change is
 *    "ready for you to apply". She says what she did, truthfully.
 */

// Jessica's words, verbatim (2026-12-13). The understanding itself is
// stated where the script says "Here's what I understand from the
// idea that you provided" — see jewelOpeningMessage below.
export const JEWEL_OPENING_SCRIPT =
  "Hi, I'm Jewel. I will be your partner in your game build. " +
  "Here's what I understand from the idea that you provided. " +
  "Is this correct? Or is there something I should change?";

/** The first message of a build chat: the verbatim script with the
 *  creator's idea stated as the understanding, in plain words. The
 *  script's sentences stay verbatim and in order; the understanding
 *  sits where the script points at it. When there is no idea yet
 *  (a bare scratch start), the message asks for it instead of
 *  inventing one. The build noun follows the kind (Jessica,
 *  2026-12-13): "game" for a gameshow or game night, "show" for a
 *  talk show or radio show, "class" for a classroom. The gameshow
 *  wording is the verbatim dictation; the other kinds keep the same
 *  sentences with only that word changed, so a talk show never opens
 *  with "your game build". */
export function jewelOpeningMessage(
  understanding: string,
  buildNoun: "game" | "show" | "class" = "game"
): string {
  const idea = String(understanding || "").trim();
  const noun = buildNoun === "show" || buildNoun === "class" ? buildNoun : "game";
  if (!idea) {
    return (
      `Hi, I'm Jewel. I will be your partner in your ${noun} build. ` +
      "You haven't told me your idea yet — tell me what you want to build, in your own words, " +
      "and I'll repeat back what I understand before we build anything. " +
      "Is this correct? Or is there something I should change?"
    );
  }
  return (
    `Hi, I'm Jewel. I will be your partner in your ${noun} build. ` +
    `Here's what I understand from the idea that you provided: ${idea} ` +
    "Is this correct? Or is there something I should change?"
  );
}

/** True when a reply opens with the verbatim script (the understanding
 *  may follow inside it, or the no-idea ask may replace it). The build
 *  noun varies by kind, so any of the three openings counts. The check
 *  is the script's first sentence — the part identical across the bare
 *  script, the seeded greeting, and the no-idea ask. (The old check
 *  compared against the whole bare script, so it never matched a
 *  seeded greeting at all — the understanding sits inside it.) */
export function opensWithScript(reply: string): boolean {
  const text = String(reply || "").trim();
  return ["game", "show", "class"].some((noun) =>
    text.startsWith(`Hi, I'm Jewel. I will be your partner in your ${noun} build.`)
  );
}

/** True when this is the first turn of a build chat: no assistant
 *  message has been sent yet, so no opening script has reached the
 *  creator. A seeded greeting counts as the opening — the route only
 *  prepends the script when there is none. */
export function isFirstBuildTurn(history: unknown): boolean {
  if (!Array.isArray(history)) return true;
  return !history.some(
    (message: any) => message && typeof message === "object" && message.role === "assistant"
  );
}

/**
 * Words that claim a change is waiting for the creator to apply it —
 * the exact failure live in the Word Smith project (2026-12-13):
 * Jewel told the creator a wheel change was "ready for you to apply"
 * while the dashboard already showed it applied. The page applies
 * Jewel's prepared changes the moment her reply arrives, so any such
 * claim is false by construction. The route rejects a reply carrying
 * one on the first attempt (the model gets one repair retry) and
 * rewrites it to the truth on the second.
 */
const READY_TO_APPLY = /\bready\s+(?:for\s+you\s+)?to\s+apply\b/i;

export function hasReadyToApplyClaim(reply: string): boolean {
  return READY_TO_APPLY.test(String(reply || ""));
}

/** Rewrite a "ready to apply" claim into what actually happened: the
 *  change was applied when the reply arrived. */
export function rewriteReadyToApply(reply: string): string {
  return String(reply || "").replace(
    READY_TO_APPLY,
    "I've applied it"
  );
}

/**
 * Did the creator explicitly ask to go to staging? Only their own
 * words count — "let's stage it", "take me to staging", "set the
 * stage". A vague "what's next" is not an ask, and Jewel suggesting
 * staging is never an ask.
 */
export function wantsStaging(requestText: string): boolean {
  const request = String(requestText || "").toLowerCase();
  return (
    /\b(set|stage|go to|take me to|move (?:me |us )?to|let'?s (?:go )?stage)\b[^.?!]{0,40}\b(stag(?:e|ing)|build space)\b/.test(request) ||
    /\blet'?s stage it\b/.test(request) ||
    /\bstage (?:it|this|my (?:game|show))\b/.test(request)
  );
}

export type JewelNavigateInput = {
  stage?: unknown;
  stepId?: unknown;
  targetId?: unknown;
  skipStepId?: unknown;
};

/**
 * The staging guard (Jessica, 2026-12-13 — the Word Smith failure:
 * the background build moved a brand new user to staging before he
 * had built anything, which confused him from the jump). In the
 * create area (workspaceStage "workshop"), a navigate directive
 * pointing at Set the Stage (stage 1) or Showtime! (stage 2) is
 * dropped unless the creator explicitly asked to go there in this
 * same request. Stage-0 directives — including opening the Library
 * drawer — always pass through, and once the creator IS in Set the
 * Stage, navigation there is theirs to use.
 */
export function clampCreateAreaNavigate<T extends JewelNavigateInput>(
  navigate: T | null | undefined,
  workspaceStage: string | undefined,
  requestText: string
): T | null {
  if (!navigate || typeof navigate !== "object") return null;
  if (navigate.stage !== 1 && navigate.stage !== 2) return navigate;
  if (workspaceStage === "build") return navigate;
  if (wantsStaging(requestText)) return navigate;
  return null;
}
