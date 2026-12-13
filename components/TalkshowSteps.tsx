"use client";

import { useState } from "react";
import type { ProjectAsset, TalkSlide } from "../lib/project";
import { backgroundAssets, findSignAsset } from "../lib/backdrop-text";
import { assetCategory } from "../lib/asset-folders";
import { quizQuestionsOf } from "../lib/quiz";
import { isVideo } from "../lib/workshop-libraries";
import { SLIDES_CHANGES } from "../lib/talkshow-path";
import AssetThumbnail from "./AssetThumbnail";
import { ChangeList } from "./GameshowWorkshop";
import { type TalkshowWorkshopProps } from "./TalkshowWorkshop";

const assetKey = (asset: ProjectAsset) => asset.storageKey || asset.name;

export function BackdropStageMedia({ asset, classroom }: { asset: ProjectAsset; classroom?: boolean }) {
  if (!asset.url) return <ExampleStageMedia classroom={classroom} />;
  if (isVideo(asset)) {
    return <video src={asset.url} autoPlay loop muted playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />;
  }
  return <img src={asset.url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />;
}

/** The pictured example stage for an empty project: the site's own
 * artwork for the project's branch — the Talk Show stage, or the
 * classroom for a classroom project — so a step demonstrates with a
 * real picture that matches the branch, never a flat gradient void.
 * Labelled as an example wherever it stands in. */
export function ExampleStageMedia({ classroom }: { classroom?: boolean }) {
  return <img className="gsw-bg" src={classroom ? "/redesign/classroom-backdrop-example.webp" : "/redesign/talk-backdrop-example.webp"} alt="" />;
}

/** The animated example: the project's own moving backdrop when it has
 * one; otherwise the site's own animated artwork for the project's
 * branch (the talk-show backdrop loop, or the classroom loop for a
 * classroom project) — a real looping visual, honestly labelled. */
export function AnimatedExampleMedia({ project }: { project: TalkshowWorkshopProps["project"] }) {
  const animated = backgroundAssets(project).find(asset => isVideo(asset) && asset.url);
  if (animated) return <BackdropStageMedia asset={animated} />;
  return <video src={project.talkBranch === "classroom" ? "/redesign/classroom-animated-backdrop.mp4" : "/redesign/talk-backdrop-example-animated.mp4"} autoPlay loop muted playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />;
}

/* ---------------- Area 6 · Quiz or follow-up questions ---------------- */

type DemoQuizQuestion = { question: string; options: string[]; correctIndex: number };

export function QuizFlip({ q }: { q: DemoQuizQuestion }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className="gsw-flipwrap">
      <div
        className={"gsw-flip gsw-mini-flip" + (flipped ? " flipped" : "")}
        onClick={() => setFlipped(f => !f)}
        role="button" aria-label={`Flip the quiz card: ${q.question}`}
      >
        <div className="gsw-face"><div className="gsw-mini-face" style={{ height: "100%" }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 2.2, color: "#20e8ff", textTransform: "uppercase" }}>Quiz · Question</div>
          <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.35, marginTop: 6 }}>{q.question}</div>
          <div style={{ marginTop: 10, display: "grid", gap: 5 }}>
            {q.options.map((option, i) => (
              <span key={i} style={{ fontSize: 13.5, color: "#d9d3ec" }}><b style={{ color: "#e9c979" }}>{String.fromCharCode(65 + i)}.</b> {option}</span>
            ))}
          </div>
          <div style={{ fontSize: 12, color: "#948bb3", marginTop: 10 }}>Tap to flip — the answer is on the back, for your eyes until the reveal.</div>
        </div></div>
        <div className="gsw-face back"><div className="gsw-mini-face" style={{ height: "100%" }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 2.2, color: "#20e8ff", textTransform: "uppercase" }}>Correct answer</div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6 }}>{String.fromCharCode(65 + q.correctIndex)}. {q.options[q.correctIndex]}</div>
          <div style={{ fontSize: 12, color: "#948bb3", marginTop: 6 }}>Your audience sees the choices — never which one is right — until you reveal it during the show.</div>
        </div></div>
      </div>
    </div>
  );
}

/* ---------------- Area 8 · Anything we missed? (deck + toolbox doors live here) ---------------- */

type SlideCandidate = { kind: TalkSlide["kind"]; label: string; refKey: string; asset: ProjectAsset | null };

function slideCandidates(project: TalkshowWorkshopProps["project"]): SlideCandidate[] {
  const out: SlideCandidate[] = [];
  const sign = findSignAsset(project);
  if (sign) out.push({ kind: "sign", label: `Your sign — ${project.name || sign.name}`, refKey: assetKey(sign), asset: sign });
  for (const asset of backgroundAssets(project)) {
    if (sign && assetKey(asset) === assetKey(sign)) continue;
    out.push({ kind: "backdrop", label: asset.name, refKey: assetKey(asset), asset });
  }
  for (const tool of project.gameTools || []) {
    if (!tool.enabled) continue;
    if (tool.type === "trivia-list" && quizQuestionsOf(tool).length > 0) out.push({ kind: "quiz", label: `Quiz — ${tool.name}`, refKey: tool.id, asset: null });
  }
  for (const comp of project.compositions || []) {
    if ((comp.clips || []).length === 0) continue;
    out.push({ kind: "composition", label: `Package — ${comp.name}`, refKey: comp.id, asset: null });
  }
  for (const asset of project.assets || []) {
    if (asset.inProject && asset.role !== "background") out.push({ kind: "media", label: asset.name, refKey: assetKey(asset), asset });
  }
  return out;
}

/** The asset a saved slide points at, when it points at one — so the deck
 * shows the slide's real picture, not a text row. */
function slideAsset(project: TalkshowWorkshopProps["project"], slide: TalkSlide): ProjectAsset | null {
  if (slide.kind !== "sign" && slide.kind !== "backdrop" && slide.kind !== "media") return null;
  return (project.assets || []).find(asset => assetKey(asset) === slide.refKey) || null;
}

/** A slide's face when it has no picture of its own — the same glyphs the
 * toolbox tiles use, on a stage-colored card. */
function SlideFace({ kind }: { kind: TalkSlide["kind"] }) {
  const glyph = kind === "quiz" ? "?" : kind === "youtube" ? "▶" : kind === "composition" ? "⚡" : "▭";
  return <span className="tsw-slideface" aria-hidden="true">{glyph}</span>;
}

const SLIDE_KIND_LABELS: Record<TalkSlide["kind"], string> = {
  sign: "Sign", backdrop: "Backdrop", quiz: "Quiz", youtube: "YouTube", media: "Media", composition: "Package",
};

/** The hand-arranged deck, kept whole from the earlier Slides step — it
 * lives in the Anything-we-missed topic now. Narrow props (the project,
 * the page's save path, an optional Jewel-ask for its change list) so the
 * visual stage can render it bare — the deck itself, no change list. */
export function DeckArranger({ project, onSaveProject, onAskJewel, bare }: {
  project: TalkshowWorkshopProps["project"];
  onSaveProject: TalkshowWorkshopProps["onSaveProject"];
  onAskJewel?: TalkshowWorkshopProps["onAskJewel"];
  bare?: boolean;
}) {
  const deck: TalkSlide[] = Array.isArray(project.talkDeck) ? project.talkDeck : [];
  const candidates = slideCandidates(project);
  const inDeck = (candidate: SlideCandidate) => deck.some(slide => slide.kind === candidate.kind && slide.refKey === candidate.refKey);
  const save = (next: TalkSlide[]) => onSaveProject({ ...project, talkDeck: next });
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= deck.length) return;
    const next = [...deck];
    [next[index], next[target]] = [next[target], next[index]];
    save(next);
  };
  return (
    <div>
      <div className="gsw-seclabel">Your deck — line up your show’s moments, in order</div>
      {deck.length ? (
        <div className="tsw-deckstrip">
          {deck.map((slide, i) => {
            const asset = slideAsset(project, slide);
            return (
              <div key={slide.id} className="tsw-slide">
                <div className="tsw-slidevis">
                  {asset ? <AssetThumbnail asset={asset} kind={assetCategory(asset)} /> : slide.kind === "backdrop" || slide.kind === "sign" ? <ExampleStageMedia classroom={project.talkBranch === "classroom"} /> : <SlideFace kind={slide.kind} />}
                  <span className="tsw-sliden">{i + 1}</span>
                </div>
                <div className="tsw-slidelabel">{slide.label}</div>
                <div className="tsw-slidekind">{SLIDE_KIND_LABELS[slide.kind]}</div>
                <span className="tsw-deckbtns">
                  <button type="button" aria-label={`Move ${slide.label} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" aria-label={`Move ${slide.label} down`} disabled={i === deck.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" aria-label={`Remove ${slide.label} from the deck`} onClick={() => save(deck.filter((_, j) => j !== i))}>✕</button>
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="gsw-seclabel" style={{ marginBottom: 8 }}>Example deck — yours will line up like this</div>
          <div className="tsw-deckstrip" aria-hidden="true">
            {([["sign", "Your sign"], ["backdrop", "Opening backdrop"], ["quiz", "Quiz"], ["youtube", "Video moment"]] as [TalkSlide["kind"], string][]).map(([kind, label], i) => (
              <div key={kind} className="tsw-slide">
                <div className="tsw-slidevis">
                  {kind === "sign" || kind === "backdrop" ? <ExampleStageMedia classroom={project.talkBranch === "classroom"} /> : <SlideFace kind={kind} />}
                  <span className="tsw-sliden">{i + 1}</span>
                </div>
                <div className="tsw-slidelabel">{label}</div>
                <div className="tsw-slidekind">Example</div>
              </div>
            ))}
          </div>
          <p className="gsw-hint">Your deck is empty — add the moments you’ve made below, in the order you’ll present them.</p>
        </>
      )}
      <p className="gsw-demostatus" style={{ marginTop: 8 }}>Preparing only — the clickers that run your slides live arrive in Set the Stage.</p>

      <div className="gsw-seclabel" style={{ marginTop: 22 }}>What you’ve made — add it to the deck</div>
      {candidates.length ? (
        <div className="gsw-shelf">
          {candidates.map(candidate => candidate.asset ? (
            <button
              key={`${candidate.kind}:${candidate.refKey}`} type="button" className="gsw-asset"
              disabled={inDeck(candidate)}
              onClick={() => save([...deck, { id: crypto.randomUUID(), kind: candidate.kind, label: candidate.label, refKey: candidate.refKey }])}
            >
              <AssetThumbnail asset={candidate.asset} kind={assetCategory(candidate.asset)} />
              <div className="gsw-shade" />
              <span className="gsw-ak">{SLIDE_KIND_LABELS[candidate.kind]}</span>
              <span className="gsw-an">{candidate.label}<br />
                <span style={{ color: "#cfc8e6", fontWeight: 600, fontSize: 12 }}>{inDeck(candidate) ? "✓ In your deck" : "Tap to add"}</span>
              </span>
            </button>
          ) : (
            <button
              key={`${candidate.kind}:${candidate.refKey}`} type="button" className="gsw-asset plain"
              disabled={inDeck(candidate)}
              onClick={() => save([...deck, { id: crypto.randomUUID(), kind: candidate.kind, label: candidate.label, refKey: candidate.refKey }])}
            >
              <span className="gsw-ak">{SLIDE_KIND_LABELS[candidate.kind]}</span>
              <span className="gsw-an" style={{ position: "static" }}>{candidate.label}<br />
                <span style={{ color: "#948bb3", fontWeight: 600, fontSize: 12 }}>{inDeck(candidate) ? "✓ In your deck" : "Tap to add"}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="gsw-hint">Nothing to arrange yet — your sign, backdrops, quiz and packages appear here as you make them.</p>
      )}
      {!bare && onAskJewel && <ChangeList title="What you can change — your slides" items={SLIDES_CHANGES} onAsk={onAskJewel} />}
    </div>
  );
}

