"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createProject, saveProjectToServer, type ProjectKind, type RadioBranch, type TalkBranch } from "../../../lib/project";
import { GAME_TEMPLATES, getGameTemplate } from "../../../lib/game-templates";
import { GAME_NIGHT_TEMPLATES, applyGameNightTemplate, getGameNightTemplate } from "../../../lib/game-night-templates";
import { PROJECT_KINDS, SETUP_PIECES, applySetupPieces, defaultSetupPieces, isKindGatedFor, projectKindInfo, setupPiecesForKind } from "../../../lib/project-kinds";
import { canUseCityCrimeScene } from "../../../lib/city-crime-scene-access";
import "./new-project.css";

type ScratchStart = { kind: ProjectKind; pieces: string[]; theme?: string; branch?: RadioBranch; talkBranch?: TalkBranch };

export default function NewProjectFlow({ ccssEntitled, viewerEmail = null }: { ccssEntitled: boolean; viewerEmail?: string | null }) {
  const router = useRouter();
  // Keep one creation request across React's development effect replay.
  const creation = useRef<Promise<string> | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState("");
  const [theme, setTheme] = useState("");
  const [begun, setBegun] = useState(false);
  const [plain, setPlain] = useState<boolean | null>(null);
  const [chosenTemplate, setChosenTemplate] = useState("");
  const [start, setStart] = useState<ScratchStart | null>(null);
  const [kind, setKind] = useState<ProjectKind | null>(null);
  // Radio only: the branch picked on the format question — the first
  // step of radio's create flow (Jessica, 2026-11-23).
  const [radioBranch, setRadioBranch] = useState<RadioBranch | null>(null);
  // Talk only: the branch picked on the branch question — "Are we
  // building a talk show or a classroom?" — the first step of talk's
  // create flow (Jessica, 2026-11-24).
  const [talkBranch, setTalkBranch] = useState<TalkBranch | null>(null);
  const [screen, setScreen] = useState<"kinds" | "talk-choice" | "radio-choice" | "scratch" | "templates" | "tpl-detail" | "gn-templates" | "gn-detail">("kinds");
  const [tplDetail, setTplDetail] = useState("");
  const [gnDetail, setGnDetail] = useState("");
  const [popup, setPopup] = useState(false);
  const [pieces, setPieces] = useState<string[]>(() => SETUP_PIECES.filter(piece => piece.defaultOn).map(piece => piece.id));

  // Template and idea links carry their own starting point, so they create
  // immediately. A plain New Project visit gets the kind-picker flow.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasStart = !!(params.get("template")?.trim() || params.get("idea")?.trim());
    setPlain(!hasStart);
    if (hasStart) setBegun(true);
  }, []);

  useEffect(() => {
    if (!begun) return;
    let cancelled = false;
    if (!creation.current) {
      const params = new URLSearchParams(window.location.search);
      const idea = params.get("idea")?.trim().slice(0, 12000) || "";
      const templateId = params.get("template")?.trim() || chosenTemplate;
      const template = templateId ? getGameTemplate(templateId) : undefined;
      const gnTemplate = !template && templateId ? getGameNightTemplate(templateId) : undefined;
      // Restricted templates (e.g. City Crime Scene): verify entitlement before creating.
      // The save-time backstop strips restricted tools server-side, but this avoids
      // a confusing create-then-strip for unauthorized users.
      const checkEntitlement = (async () => {
        if (!template || !template.restricted) return true;
        try {
          const res = await fetch("/api/me", { cache: "no-store" });
          const me = await res.json();
          const email = String(me?.email || "").toLowerCase();
          return canUseCityCrimeScene(email);
        } catch {
          return false;
        }
      })();
      let project = createProject("");
      if (template) {
        const draft = template.buildDraft();
        // The universal two-input start (Jessica, 2026-11-15): the
        // template's open view asked for the creator's own title and
        // theme, and they seed the project exactly as the Game Night
        // template path seeds them — title as the name, theme as the
        // project idea and gamePlan.theme. Blanks mirror the scratch
        // path: no title falls back to the template's name, no theme
        // stamps nothing.
        const creatorTheme = theme.trim();
        project.name = name.trim() || draft.name;
        project.description = creatorTheme || draft.description;
        if (creatorTheme) project.gamePlan = { ...(project.gamePlan || {}), theme: creatorTheme };
        project.overlay = { ...project.overlay, ...draft.overlay };
        project.gameTools = draft.gameTools;
        project.controls = draft.controls;
        project.prompt = `Started from the "${template.name}" template.`;
        project.templateId = template.id;
        // Every template in the gallery is a gameshow; City Crime Scene too.
        project.kind = "gameshow";
        // A template starts exactly like scratch (Jessica, 2026-12-12):
        // Jewel's understanding base is the synopsis at the top of the
        // template's detail view AND the creator's idea together — she
        // gives the rundown from both and waits for their yes or their
        // correction before building anything. From that point on it is
        // exactly like build-from-scratch; the only difference is the
        // template they picked. The game is NOT ready yet — nothing is
        // built from the idea until they confirm the rundown.
        project.messages = [{
          role: "assistant",
          text: creatorTheme
            ? `Here's what I understand from your idea — you picked the "${template.name}" template: ${template.description} And you want it to be ${creatorTheme}. Tell me if that's right: say yes and we'll build it, or tell me what to change. Let's start with your background once you say yes — how do you want your show to look? Tell me what you see, still or moving, and I'll make it.`
            : `Here's what I understand — you picked the "${template.name}" template: ${template.description} Tell me what you envision for it — describe what you see in your head — and I'll repeat back what I understand before we build anything. Let's start with your background once you say yes — how do you want your show to look? Tell me what you see, still or moving, and I'll make it.`,
        }];
      } else if (gnTemplate) {
        // Game Night template: the project starts as a multiplayer game
        // night holding the template's starter content, ready to
        // customize with Jewel (Jessica's design, 2026-11-15). The
        // creator's own title and theme — asked on the template's open
        // view, the universal two-input start — go in with it.
        applyGameNightTemplate(project, gnTemplate, name, theme);
      } else {
        project.prompt = idea;
        project.workflow = { stage: 0, workshopStep: 0, promptDraft: idea };
        if (idea) project.gamePlan = { theme: idea };
        project.name = name.trim() || "New Project";
        project.description = "Your TikTok LIVE creation workspace.";
        project.controls = [];
        project.overlay = { ...project.overlay, title: name.trim() ? name.trim().toUpperCase() : "YOUR LIVESTREAM", showCharacter: false };
        project.messages = [{
          role: "assistant",
          text: "Tell me what you want to create, or start with the trivia generator, board and tool templates, uploads, or Asset Composer. Your draft is ready to customize.",
        }];
        if (start) {
          // Scratch start from the kind flow: stamp the kind and add the
          // pieces the start carries — the popup's defaults for a
          // scratch gameshow or game night; none for radio or talk,
          // which have no pieces step.
          project.kind = start.kind;
          // A gameshow or talk show starts with the ask (Jessica,
          // 2026-11-03/04): the title and the theme/vibe/subject the
          // creator gave on the setup screen seed the project before
          // anything else exists.
          if ((start.kind === "talk" || start.kind === "gameshow") && start.theme) {
            project.gamePlan = { ...(project.gamePlan || {}), theme: start.theme };
          }
          // Talk Show or Classroom (Jessica, 2026-11-24): the branch
          // picked on the branch question — the first question of
          // talk's create flow — is stored on the project, and the
          // canned Jewel greeting is talk-worded, branch-aware: the
          // shared seed above speaks of a trivia generator and board
          // templates — gameshow furniture inside a talk show or a
          // classroom. Both branches then live in the same three
          // areas as every livestream builder (Imagine and Create,
          // Set the Stage, Showtime!); the branch frames the work
          // inside them, nothing more.
          if (start.kind === "talk") {
            if (start.talkBranch) project.talkBranch = start.talkBranch;
            project.messages = [{
              role: "assistant",
              text: start.talkBranch === "classroom"
                ? "Tell me about your class — build your curriculum, make quizzes, tasks and tests from it, design a backdrop for each lesson, or set up your classroom dashboard. Your class is ready to shape."
                : "Tell me about your talk show — design your background artwork, make music or a cutscene video, plan your opening prompt, or set up your talk show dashboard. Your show is ready to shape.",
            }];
          }
          // A game night seeds its theme the same way (Jessica,
          // 2026-11-15): the two-input ask is universal, so the theme
          // the creator gave on the setup screen is in gamePlan.theme
          // before anything else exists.
          if (start.kind === "multiplayer" && start.theme) {
            project.gamePlan = { ...(project.gamePlan || {}), theme: start.theme };
          }
          // Radio (Jessica, 2026-11-23): the branch picked on the
          // format question is stored on the project, and on the
          // radio/DJ branch the music-show answer seeds
          // gamePlan.theme exactly like a talk or gameshow theme —
          // that is what seeds Jewel. Karaoke carries no theme, and
          // radio's scratch start carries no pieces (no pieces step).
          if (start.kind === "radio") {
            if (start.branch) project.radioBranch = start.branch;
            if (start.theme) project.gamePlan = { ...(project.gamePlan || {}), theme: start.theme };
            // The canned Jewel greeting is radio-worded for a radio
            // project (Jessica, 2026-11-23): the shared seed above
            // speaks of a trivia generator and board templates —
            // another kind's furniture in a music show. Branch-aware,
            // like the stage's example asks.
            project.messages = [{
              role: "assistant",
              text: start.branch === "karaoke"
                ? "Tell me about your karaoke night — build your song list, set up a sound board for intros and effects, make an intro, a background or a video cutscene, or bring your own music in with uploads. Your show is ready to shape."
                : start.branch === "radio-dj"
                  ? "Tell me about your show — build your playlist, set up a DJ deck to play and merge your songs, add a sound board for stings and effects, make a theme song, a background or a video cutscene, or bring your own music in with uploads. Your show is ready to shape."
                  : "Tell me about your show — build your playlist, set up a sound board, make a theme song, a background or a video cutscene, or bring your own music in with uploads. Your show is ready to shape.",
            }];
          }
          // A gameshow starts with a rundown, not a build (Jessica,
          // 2026-12-12): before Jewel builds anything she repeats back
          // what she understands from the creator's idea, in plain
          // words, and waits for their yes or their correction. Only
          // on their yes does she start — with the background.
          if (start.kind === "gameshow") {
            project.messages = [{
              role: "assistant",
              text: start.theme
                ? `Here's what I understand from your idea — "${start.theme}". Tell me if that's right: say yes and we'll build it, or tell me what to change. Let's start with your background once you say yes — how do you want your show to look? Tell me what you see, still or moving, and I'll make it.`
                : "Tell me what you envision for your show — describe what you see in your head — and I'll repeat back what I understand before we build anything. Let's start with your background once you say yes — how do you want your show to look? Tell me what you see, still or moving, and I'll make it.",
            }];
          }
          project = applySetupPieces(project, start.pieces);
        }
      }
      creation.current = checkEntitlement.then(entitled => {
        if (!entitled) throw new Error("This template is restricted to specific accounts.");
        return saveProjectToServer(project);
      }).then(() => project.id);
    }
    creation.current.then(
      id => { if (!cancelled) router.replace(`/project/${id}`); },
      failure => { if (!cancelled) setError(failure instanceof Error ? failure.message : "Project could not be created."); },
    );
    return () => { cancelled = true; };
  }, [router, attempt, begun, chosenTemplate, start]);

  function retry() {
    creation.current = null;
    setError("");
    setAttempt(value => value + 1);
  }

  function chooseKind(next: ProjectKind) {
    // Coming Soon kinds cannot be chosen — the card is disabled, and this
    // guard keeps every other caller out of the scratch screen too. The
    // exception is a radio pilot account (Jessica, 2026-11-25): radio is
    // available to her account and sycoinc23's account only, by email.
    if (isKindGatedFor(next, viewerEmail)) return;
    setKind(next);
    setPieces(defaultSetupPieces(next));
    if (next === "gameshow" || next === "multiplayer") {
      setPopup(true);
      return;
    }
    // Talk Show or Classroom (Jessica, 2026-11-24): the branch
    // question stands alone as its own first step, the way the
    // gameshow start stands alone — no fields on it, and picking a
    // branch is what brings up that branch's start screen. The name
    // suggestion waits for the pick (pickTalkBranch): a talk show is
    // suggested "My Talk Show"; a classroom is not a talk show.
    // Radio works the same way (Jessica, 2026-12-12): its format
    // question is its own pictured first step, separate from the
    // title screen.
    if (next === "talk") {
      setScreen("talk-choice");
      return;
    }
    if (next === "radio") {
      setScreen("radio-choice");
      return;
    }
    setScreen("scratch");
  }

  // Talk's standalone choice step: picking a branch sets it and
  // advances to that branch's start screen, whose headings and
  // fields are the branch's own (Jessica, 2026-11-24).
  function pickTalkBranch(branch: TalkBranch) {
    setTalkBranch(branch);
    setScreen("scratch");
  }

  function closePopup() {
    setPopup(false);
    setKind(null);
  }

  // Radio's standalone choice step: picking a branch sets it and
  // advances to the title screen (Jessica, 2026-12-12).
  function pickRadioBranch(branch: RadioBranch) {
    setRadioBranch(branch);
    setScreen("scratch");
  }

  function startScratch() {
    if (!kind || isKindGatedFor(kind, viewerEmail)) return;
    // Radio's format question comes first (Jessica, 2026-11-23): with
    // no branch picked there is nothing to create — the branch is
    // stored on the project, so creation cannot start without it.
    if (kind === "radio" && !radioBranch) return;
    // Talk's branch question comes first (Jessica, 2026-11-24): with
    // no branch picked there is nothing to create — the branch is
    // stored on the project, so creation cannot start without it.
    if (kind === "talk" && !talkBranch) return;
    const scratch: ScratchStart = { kind, pieces: [...pieces], theme: kind === "talk" || kind === "gameshow" ? theme.trim() || undefined : undefined };
    // A game night starts with the same two-input ask (Jessica,
    // 2026-11-15): the creator's theme rides along exactly like a
    // show's, so creation can seed it the same way.
    if (kind === "multiplayer") scratch.theme = theme.trim() || undefined;
    // Radio (Jessica, 2026-11-23): no pieces step, so the scratch
    // start carries no pieces. The branch rides along, and on the
    // radio/DJ branch the music-show answer is the theme that seeds
    // the project; karaoke asks nothing more, so it carries no theme.
    if (kind === "radio") {
      scratch.pieces = [];
      scratch.branch = radioBranch ?? undefined;
      scratch.theme = radioBranch === "radio-dj" ? theme.trim() || undefined : undefined;
    }
    // Talk Show or Classroom (Jessica, 2026-11-24): her sequence has
    // no pieces step — after the branch question, the title, and the
    // topic (talk show) or subject content (classroom), the creator
    // goes to Jewel. The branch rides along, and the topic/subject
    // answer is the theme that seeds the project exactly as talk's
    // theme seeding already works (it is already on the scratch
    // start above). The two talk pieces (question cards, video
    // clips) stay available through Jewel and the Library — no
    // capability is removed, only the step.
    if (kind === "talk") {
      scratch.pieces = [];
      scratch.talkBranch = talkBranch ?? undefined;
    }
    setStart(scratch);
    setBegun(true);
  }

  function chooseTemplate(templateId: string) {
    setChosenTemplate(templateId);
    setBegun(true);
  }

  if (plain && !begun && !error) {
    const kindInfo = kind ? projectKindInfo(kind) : undefined;
    // Talk's headings carry the branch (Jessica, 2026-11-24): the
    // choice step is badged for both branches, and each branch's
    // start screen is badged and headed for that branch alone — a
    // classroom never wears talk show headings.
    const chipText = !kindInfo ? "New project"
      : kind === "talk" && screen === "talk-choice" ? "Talk show or classroom project"
      : kind === "talk" && talkBranch === "classroom" ? "Classroom project"
      : kindInfo.chipLabel;
    const scratchHeadingText = kindInfo && kind === "talk" && talkBranch === "classroom" ? "Build your classroom" : kindInfo?.scratchHeading;
    // City Crime Scene is not a template — it has its own builder inside a
    // project — so restricted entries never appear in this gallery.
    const visibleTemplates = GAME_TEMPLATES.filter(template => !template.restricted);
    return (
      <main className="np-page">
        <div className="np-flow">
          <Link href="/" className="np-logo display">TTC <span>GAME LAB</span></Link>
          <div className="np-fstep on">1 · Imagine and Create</div><div className="np-arrow">→</div>
          <div className="np-fstep">2 · Set the Stage</div><div className="np-arrow">→</div>
          <div className="np-fstep">3 · Showtime!</div>
        </div>

        <div className="np-main">
          <div className="np-proj">
            <div className={`np-chip${kindInfo ? " set" : ""}`}>{chipText}</div>
          </div>

          {screen === "kinds" && (
            <div>
              <div className="np-ask">One question: <b>what are you making?</b></div>
              <div className="np-kinds">
                {PROJECT_KINDS.map(info => {
                  // The gate is per-viewer: a Coming Soon kind renders its
                  // disabled banded card for everyone except the accounts
                  // entitled to it. Radio's entitlement is exactly two
                  // accounts (Jessica, 2026-11-25: hers and
                  // sycoinc23's, by email — see canUseRadioKind) — for
                  // them the card is a plain selectable card, exactly
                  // like an open kind's; everyone else, other admins
                  // included, gets the banded Coming Soon card.
                  const gated = isKindGatedFor(info.id, viewerEmail);
                  return gated ? (
                    <button key={info.id} type="button" className="np-kind soon" disabled aria-disabled="true" aria-label={`${info.title} — Coming Soon!`}>
                      <img src={info.image} alt="" />
                      <div className="np-shade" />
                      <div className="np-txt">
                        <div className="np-kick">{info.kicker}</div>
                        <div className="np-t display">{info.title}</div>
                        <div className="np-d">{info.description}</div>
                      </div>
                      <div className="np-soonband display" aria-hidden="true">Coming Soon!</div>
                    </button>
                  ) : (
                    <button key={info.id} type="button" className="np-kind" onClick={() => chooseKind(info.id)}>
                      <img src={info.image} alt="" />
                      <div className="np-shade" />
                      <div className="np-txt">
                        <div className="np-kick">{info.kicker}</div>
                        <div className="np-t display">{info.title}</div>
                        <div className="np-d">{info.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {screen === "talk-choice" && kind === "talk" && (
            <div>
              <button type="button" className="np-back" onClick={() => { setScreen("kinds"); setKind(null); setRadioBranch(null); setTalkBranch(null); }}>← Back to kinds</button>
              <div className="np-kick">Talk show or classroom project</div>
              <h3 className="display np-choicehead">Are we building a talk show or a classroom?</h3>
              <button type="button" className="np-opt" onClick={() => pickTalkBranch("talk-show")}>
                <img src="/redesign/talk-backdrop-example.webp" alt="A pictured talk-show stage" style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 12 }} />
                <div>
                  <div className="np-t">Talk show</div>
                  <div className="np-d">Your show, your topic — you host the conversation live.</div>
                </div>
              </button>
              <button type="button" className="np-opt" onClick={() => pickTalkBranch("classroom")}>
                <img src="/redesign/classroom-backdrop-example.webp" alt="A pictured classroom" style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 12 }} />
                <div>
                  <div className="np-t">Classroom</div>
                  <div className="np-d">Your class, your subject — you teach it live, lesson by lesson.</div>
                </div>
              </button>
            </div>
          )}

          {screen === "radio-choice" && kind === "radio" && (
            <div>
              <button type="button" className="np-back" onClick={() => { setScreen("kinds"); setKind(null); setRadioBranch(null); setTalkBranch(null); }}>← Back to kinds</button>
              <div className="np-kick">Radio, DJ, or karaoke project</div>
              <h3 className="display np-choicehead">Is this a radio/DJ live stream, or a karaoke live?</h3>
              <img src="/redesign/kind-radio.webp" alt="A live radio broadcast" style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 16, marginBottom: 12 }} />
              <button type="button" className="np-opt" onClick={() => pickRadioBranch("radio-dj")}>
                <div className="np-ic">🎧</div>
                <div>
                  <div className="np-t">Radio / DJ live stream</div>
                  <div className="np-d">You run the music live — a DJ set or a music show of your own.</div>
                </div>
              </button>
              <button type="button" className="np-opt" onClick={() => pickRadioBranch("karaoke")}>
                <div className="np-ic">🎤</div>
                <div>
                  <div className="np-t">Karaoke live</div>
                  <div className="np-d">Your singers take the mic, one at a time.</div>
                </div>
              </button>
            </div>
          )}

          {screen === "scratch" && kindInfo && (
            <div>
              <button type="button" className="np-back" onClick={() => { if (kind === "talk") { setScreen("talk-choice"); } else { setScreen("kinds"); setKind(null); setRadioBranch(null); setTalkBranch(null); } }}>← {kind === "talk" ? "Back" : "Back to kinds"}</button>
              <div className="np-setuphead">
                <div className="display">{scratchHeadingText}</div>
                <div className="np-chip set">From scratch</div>
              </div>
              {kind === "talk" ? (
                <>
                  <div className="np-ask">First things first — {talkBranch === "classroom" ? <><b>the title of your class</b>, and <b>what you envision for your class</b></> : <><b>the title of your talk show</b>, and <b>what you envision for your talk show</b></>}</div>
                  <div className="np-fieldlabel">{talkBranch === "classroom" ? "Class title" : "Show title"}</div>
                  <input className="np-nameinput" aria-label={talkBranch === "classroom" ? "Class title" : "Show title"} maxLength={100} placeholder={talkBranch === "classroom" ? "Type your class's title here" : "Type your show's title here"} value={name} onChange={event => setName(event.target.value)} />
                  <div className="np-fieldlabel">{talkBranch === "classroom" ? "Tell Jewel what you envision for your class" : "Tell Jewel what you envision for your talk show"}</div>
                  <input className="np-nameinput" aria-label={talkBranch === "classroom" ? "Tell Jewel what you envision for your class" : "Tell Jewel what you envision for your talk show"} maxLength={200} placeholder={talkBranch === "classroom" ? "Tell Jewel what you envision for your class" : "Tell Jewel what you envision for your talk show"} value={theme} onChange={event => setTheme(event.target.value)} />
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 18 }}>
                    <div>
                      <div className="np-d" style={{ marginBottom: 6 }}>Flat — a still, artistic backdrop</div>
                      <div style={{ position: "relative", minHeight: 150, borderRadius: 16, overflow: "hidden", background: "#17131f" }}>
                        <img src={talkBranch === "classroom" ? "/redesign/classroom-backdrop-example.webp" : "/redesign/talk-backdrop-example.webp"} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                        <span style={{ position: "absolute", left: 10, bottom: 8, background: "rgba(8,6,14,.72)", color: "#e9c979", borderRadius: 999, padding: "4px 10px", fontSize: 12.5, fontWeight: 700 }}>{talkBranch === "classroom" ? "Example · a pictured classroom backdrop" : "Example · a pictured talk-show stage"}</span>
                      </div>
                    </div>
                    <div>
                      <div className="np-d" style={{ marginBottom: 6 }}>Animated — it moves and loops</div>
                      <div style={{ position: "relative", minHeight: 150, borderRadius: 16, overflow: "hidden", background: "#17131f" }}>
                        <video src={talkBranch === "classroom" ? "/redesign/classroom-animated-backdrop.mp4" : "/redesign/talk-backdrop-example-animated.mp4"} autoPlay loop muted playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                        <span style={{ position: "absolute", left: 10, bottom: 8, background: "rgba(8,6,14,.72)", color: "#e9c979", borderRadius: 999, padding: "4px 10px", fontSize: 12.5, fontWeight: 700 }}>{talkBranch === "classroom" ? "Example · an animated classroom backdrop, playing" : "Example · an animated talk-show backdrop, playing"}</span>
                      </div>
                    </div>
                  </div>
                </>
              ) : kind === "gameshow" ? (
                <>
                  <div className="np-ask">First things first — <b>the title of your show</b>, and <b>what you envision for your show</b>. Then tap the pieces your show needs.</div>
                  <div className="np-fieldlabel">Show title</div>
                  <input className="np-nameinput" aria-label="Show title" maxLength={100} placeholder="Type your show's title here" value={name} onChange={event => setName(event.target.value)} />
                  <div className="np-fieldlabel">Tell Jewel what you envision for your show</div>
                  <input className="np-nameinput" aria-label="Tell Jewel what you envision for your show" maxLength={200} placeholder="Tell Jewel what you envision for your show" value={theme} onChange={event => setTheme(event.target.value)} />
                </>
              ) : kind === "multiplayer" ? (
                <>
                  <div className="np-ask">First things first — <b>the title of your game</b>, and <b>what you envision for your game night</b>. Then tap the pieces your game night needs.</div>
                  <div className="np-fieldlabel">Game title</div>
                  <input className="np-nameinput" aria-label="Game title" maxLength={100} placeholder="Type your game's title here" value={name} onChange={event => setName(event.target.value)} />
                  <div className="np-fieldlabel">Tell Jewel what you envision for your game night</div>
                  <input className="np-nameinput" aria-label="Tell Jewel what you envision for your game night" maxLength={200} placeholder="Tell Jewel what you envision for your game night" value={theme} onChange={event => setTheme(event.target.value)} />
                </>
              ) : kind === "radio" ? (
                <>
                  <div className="np-ask"><b>The title of your show</b>{radioBranch === "radio-dj" ? <> — plus <b>what you envision for your show</b></> : null}</div>
                  <div className="np-fieldlabel">Show title</div>
                  <input className="np-nameinput" aria-label="Show title" maxLength={100} placeholder="Type your show's title here" value={name} onChange={event => setName(event.target.value)} />
                  {radioBranch === "radio-dj" && (
                    <>
                      <div className="np-fieldlabel">Tell Jewel what you envision for your show</div>
                      <input className="np-nameinput" aria-label="Tell Jewel what you envision for your show" maxLength={200} placeholder="Tell Jewel what you envision for your show" value={theme} onChange={event => setTheme(event.target.value)} />
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="np-ask">Two things on this screen: <b>the title of your show</b>, and <b>what you envision for your show</b>.</div>
                  <div className="np-fieldlabel">Show name</div>
                  <input className="np-nameinput" aria-label="Show name" maxLength={100} placeholder="Type your show's title here" value={name} onChange={event => setName(event.target.value)} />
                  <div className="np-fieldlabel">Tell Jewel what you envision for your show</div>
                  <input className="np-nameinput" aria-label="Tell Jewel what you envision for your show" maxLength={200} placeholder="Tell Jewel what you envision for your show" value={theme} onChange={event => setTheme(event.target.value)} />
                </>
              )}
              {kind !== "radio" && kind !== "talk" && (
              <div className="np-pieces">
                {setupPiecesForKind(kindInfo.id).map(piece => {
                  const on = pieces.includes(piece.id);
                  return (
                    <div
                      key={piece.id}
                      className={`np-piece${on ? " on" : ""}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={on}
                      onClick={() => setPieces(current => on ? current.filter(id => id !== piece.id) : [...current, piece.id])}
                      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setPieces(current => on ? current.filter(id => id !== piece.id) : [...current, piece.id]); } }}
                    >
                      {piece.image
                        ? <img src={piece.image} alt="" />
                        : <div className="np-glyph display">{piece.glyph}</div>}
                      <div className="np-shade" />
                      <div className="np-check">✓</div>
                      <div className="np-pn">{piece.label}</div>
                    </div>
                  );
                })}
              </div>
              )}
              <div className="np-ask" style={{ marginTop: "18px" }}>Okay, now let’s start building your idea with Jewel.</div>
              <div className="np-nextrow">
                <button type="button" className="np-nextbtn" disabled={(kind === "radio" && !radioBranch) || (kind === "talk" && !talkBranch)} onClick={startScratch}>Next — make it look like yours →</button>
                <span className="np-hint">{kind === "talk" && talkBranch === "classroom" ? "Then Jewel takes it from there and helps you build your class." : kind === "radio" || kind === "talk" ? "Then Jewel takes it from there and helps you build the show." : "You can add or remove pieces any time. Nothing is final here."}</span>
              </div>
              {(kind === "gameshow" || kind === "multiplayer") && (
                <div style={{ marginTop: 14 }}>
                  <button type="button" className="np-back" onClick={() => setScreen(kind === "multiplayer" ? "gn-templates" : "templates")}>Or start from a template →</button>
                </div>
              )}
            </div>
          )}

          {screen === "templates" && (
            <div>
              <button type="button" className="np-back" onClick={() => { setScreen("kinds"); setKind(null); }}>← Back to kinds</button>
              <div className="np-setuphead">
                <div className="display">Pick your show</div>
                <div className="np-chip set">Templates</div>
              </div>
              <div className="np-ask">Each one is <b>mostly finished</b>. Pick it, then change anything — tell Jewel what you want different.</div>
              <div className="np-tplgrid">
                {visibleTemplates.map(template => (
                  <div
                    key={template.id}
                    className="np-tplcard"
                    role="button"
                    tabIndex={0}
                    onClick={() => { setTplDetail(template.id); setScreen("tpl-detail"); }}
                    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setTplDetail(template.id); setScreen("tpl-detail"); } }}
                  >
                    <img src={template.image} alt="" />
                    <div className="np-shade" />
                    <div className="np-txt">
                      <div className="np-kick">{template.category}</div>
                      <div className="np-t display">{template.name}</div>
                    </div>
                  </div>
                ))}
                {ccssEntitled && (
                  <div
                    className="np-tplcard"
                    role="button"
                    tabIndex={0}
                    onClick={() => { setTplDetail("city-crime-scene"); setScreen("tpl-detail"); }}
                    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setTplDetail("city-crime-scene"); setScreen("tpl-detail"); } }}
                  >
                    <img src="/redesign/template-city-crime-scene.webp" alt="" />
                    <div className="np-shade" />
                    <div className="np-txt">
                      <div className="np-kick">Improv whodunnit</div>
                      <div className="np-t display">City Crime Scene</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {screen === "tpl-detail" && (() => {
            const template = getGameTemplate(tplDetail);
            if (!template) return null;
            return (
              <div>
                <div className="np-tplcard" style={{ cursor: "default" }}>
                  <img src={template.image} alt="" />
                  <div className="np-shade" />
                  <div className="np-txt">
                    <div style={{ fontSize: "2rem" }} aria-hidden="true">{template.icon}</div>
                    <div className="np-t display">{template.name}</div>
                  </div>
                </div>
                <p className="np-ask" style={{ marginTop: "18px" }}>{template.description}</p>
                <div className="np-ask" style={{ marginTop: "18px" }}>First things first — two things only you can give: <b>the title of your show</b>, and <b>what you envision for your show</b>.</div>
                <div className="np-fieldlabel">Show title</div>
                <input className="np-nameinput" aria-label="Show title" maxLength={100} placeholder="Type your show's title here" value={name} onChange={event => setName(event.target.value)} />
                <div className="np-fieldlabel">Tell Jewel what you envision for your show</div>
                <input className="np-nameinput" aria-label="Tell Jewel what you envision for your show" maxLength={200} placeholder="Tell Jewel what you envision for your show" value={theme} onChange={event => setTheme(event.target.value)} />
                <div className="np-nextrow">
                  <button type="button" className="np-nextbtn" onClick={() => chooseTemplate(template.id)}>Continue with this template →</button>
                  <button type="button" className="np-back" onClick={() => setScreen("templates")}>← Go back</button>
                </div>
              </div>
            );
          })()}

          {screen === "gn-templates" && (
            <div>
              <button type="button" className="np-back" onClick={() => { setScreen("kinds"); setKind(null); }}>← Back to kinds</button>
              <div className="np-setuphead">
                <div className="display">Pick your game</div>
                <div className="np-chip set">Game Night templates</div>
              </div>
              <div className="np-tplgrid">
                {GAME_NIGHT_TEMPLATES.map(template => (
                  <div
                    key={template.id}
                    className="np-tplcard"
                    role="button"
                    tabIndex={0}
                    onClick={() => { setGnDetail(template.id); setScreen("gn-detail"); }}
                    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setGnDetail(template.id); setScreen("gn-detail"); } }}
                  >
                    <img src={template.image} alt="" />
                    <div className="np-shade" />
                    <div className="np-txt">
                      <div className="np-t display">{template.name}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {screen === "gn-detail" && (() => {
            const template = getGameNightTemplate(gnDetail);
            if (!template) return null;
            return (
              <div>
                <div className="np-tplcard" style={{ cursor: "default" }}>
                  <img src={template.image} alt="" />
                  <div className="np-shade" />
                  <div className="np-txt">
                    <div style={{ fontSize: "2rem" }} aria-hidden="true">{template.icon}</div>
                    <div className="np-t display">{template.name}</div>
                  </div>
                </div>
                <p className="np-ask" style={{ marginTop: "18px" }}>{template.description}</p>
                <div className="np-ask" style={{ marginTop: "18px" }}>First things first — two things only you can give: <b>the title of your game</b>, and <b>what you envision for your game night</b>.</div>
                <div className="np-fieldlabel">Game title</div>
                <input className="np-nameinput" aria-label="Game title" maxLength={100} placeholder="Type your game's title here" value={name} onChange={event => setName(event.target.value)} />
                <div className="np-fieldlabel">Tell Jewel what you envision for your game night</div>
                <input className="np-nameinput" aria-label="Tell Jewel what you envision for your game night" maxLength={200} placeholder="Tell Jewel what you envision for your game night" value={theme} onChange={event => setTheme(event.target.value)} />
                <div className="np-nextrow">
                  <button type="button" className="np-nextbtn" onClick={() => chooseTemplate(template.id)}>Continue with this template →</button>
                  <button type="button" className="np-back" onClick={() => setScreen("gn-templates")}>← Go back</button>
                </div>
              </div>
            );
          })()}
        </div>

        {popup && (
          <div className="np-popwrap" onClick={event => { if (event.target === event.currentTarget) closePopup(); }}>
            <div className="np-pop" role="dialog" aria-modal="true" aria-label="How do you want to start?">
              <button type="button" className="np-popx" aria-label="Close" onClick={closePopup}>✕</button>
              <div className="np-kick">{kind === "multiplayer" ? "Game Night project" : "Gameshow project"}</div>
              <h3 className="display">How do you want to start?</h3>
              <div className="np-sub">Two ways in — pick one and you&apos;re building.</div>
              <button type="button" className="np-opt" onClick={() => { setPopup(false); if (kind) { setPieces(defaultSetupPieces(kind)); } setScreen("scratch"); }}>
                <div className="np-ic">✨</div>
                <div>
                  <div className="np-t">Build from Scratch</div>
                  <div className="np-d">{kind === "multiplayer" ? "A blank game night. Every piece made by you, with Jewel beside you." : "A blank stage. Every piece made by you, with Jewel beside you."}</div>
                </div>
              </button>
              <button type="button" className="np-opt" onClick={() => { setPopup(false); setScreen(kind === "multiplayer" ? "gn-templates" : "templates"); }}>
                <div className="np-ic">🎭</div>
                <div>
                  <div className="np-t">Start with a Template</div>
                  <div className="np-d">{kind === "multiplayer" ? "A ready-to-play game — Bingo, Quiz Board, Survey Showdown, and more — then make it yours." : "A mostly-finished show — Trivia Night, Million Quiz, and more — then make it yours."}</div>
                </div>
              </button>
              {ccssEntitled && (
                kind === "gameshow" ? (
                  <button type="button" className="np-opt" onClick={() => { setPopup(false); chooseTemplate("city-crime-scene"); }}>
                    <div className="np-ic">🔎</div>
                    <div>
                      <div className="np-t">City Crime Scene</div>
                      <div className="np-d">The improv whodunnit — build tonight&apos;s case.</div>
                    </div>
                  </button>
                ) : null
              )}
            </div>
          </div>
        )}

        <div className="np-foot"><Link href="/projects">Back to projects</Link></div>
      </main>
    );
  }

  return (
    <main className="loading-page">
      <div className="ai-orb">✦</div>
      <h1>{error ? "Could not open your workshop" : "Opening your workshop…"}</h1>
      {error ? <><p role="alert">{error}</p><button className="build-btn" onClick={retry}>Try again</button><Link href="/">Back to projects</Link></> : <p>Creating your blank draft with the full workshop tools.</p>}
    </main>
  );
}
