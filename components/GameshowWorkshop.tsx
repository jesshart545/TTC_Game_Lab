"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Project, ProjectAsset } from "../lib/project";
import type { WorkflowEvaluation, WorkflowStepState } from "../lib/workflow-progress";
import {
  CREATIVE_LIBERTY_TEXT, GAMESHOW_STEP_META, STEP_ASKS,
  backdropAsset, latestAssetOfKind, type ChangeItem,
} from "../lib/gameshow-path";
import { GENERATORS } from "../lib/workshop-libraries";
import { GAME_TEMPLATES } from "../lib/game-templates";
import { assetCategory } from "../lib/asset-folders";
import { assetOccurrence } from "../lib/asset-deletion";
import { UPLOAD_CAPTION } from "../lib/upload-caption";
import AssetThumbnail from "./AssetThumbnail";
import TemplateBrowser from "./TemplateBrowser";
import TriviaStep, { BoardStep, ScenesStep, ToolboxStep } from "./GameshowSteps";
import ToolsStep from "./GameshowToolDemos";
import "./gameshow-workshop.css";

/**
 * The Gameshow Workshop, rebuilt to the approved demonstration design:
 * a guided path of seven tasks (state read from Piece 1's workflow model —
 * this component keeps no completion state of its own), living
 * demonstrations instead of stacked words and forms, a plain list of what
 * can be changed under each one, and example asks that are handed to Jewel.
 * Nothing here generates or edits: Jewel is the only door, exactly as the
 * doors-close build (Piece 2, Half B) left the product.
 */

export type GameshowDoors = {
  openBoardDesigner: (toolId: string) => void;
  openCardEditor: (toolId: string) => void;
  openListEditor: (toolId: string) => void;
  openMediaEditor: (assetIndex: number) => void;
  openComposer: () => void;
  applyTemplate: (templateId: string) => void;
  upload: () => void;
  openNewList: () => void;
  openBoardTemplates: () => void;
  openToolTemplates: () => void;
  showAsset: (key: string, occurrence?: number) => void;
  /** Ask the page to delete one stored asset (the page confirms first,
   *  then runs its normal asset-deletion path). The index names the
   *  exact copy: two copies of one file share a key, so a key alone
   *  would delete the first copy when the creator picked the second. */
  deleteAsset: (asset: ProjectAsset, index?: number) => void;
  openCityCrimeScene: () => void;
  downloadTriviaPdf: (questions: any[]) => void;
  showSavedWork: () => void;
};

export type GameshowWorkshopProps = {
  project: Project;
  workflow: WorkflowEvaluation;
  activeStep: string;
  onNavigateStep: (stage: number, stepId?: string) => void;
  onAskJewel: (text: string) => void;
  onOpenJewel: () => void;
  doors: GameshowDoors;
  ccssEntitled: boolean;
};

/**
 * The light stage (components/GameshowStage.tsx) renders these same
 * screens inside Jewel's checklist model (Jessica, 2026-11-04): she
 * holds the steps and marks them herself, so the page furniture —
 * step heads, "done when" strips, checked-off lines, change piles
 * and ask strips — stands down. Screens under this context keep
 * every demonstration, shelf and manual door; only the furniture
 * is suppressed. The user just talks to Jewel.
 */
export const BareStageContext = createContext(false);

/** A ticking clock for demonstration animations (the runtime's own pattern). */
export function useNow(active: boolean): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => { setTick(t => t + 1); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return Date.now();
}

export function ChangeList({ title, items, onAsk, spring }: { title: string; items: ChangeItem[]; onAsk: (text: string) => void; spring?: string }) {
  const bare = useContext(BareStageContext);
  if (bare) return null;
  return (
    <div className="gsw-edits">
      <div className="gsw-eh">{title}</div>
      {spring && <p className="gsw-spring">{spring}</p>}
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            {item.say ? (
              <button type="button" className="gsw-ei" onClick={() => onAsk(item.say!)}>
                <span>{item.label}{item.sub && <span className="gsw-sub">{item.sub}</span>}</span>
                <span className="gsw-ask-arrow">TAP TO ASK →</span>
              </button>
            ) : (
              <span className="gsw-ei"><span>{item.label}{item.sub && <span className="gsw-sub">{item.sub}</span>}</span></span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AskStrip({ stepId, note, onAskJewel: onAsk, onOpenJewel, extra }: GameshowWorkshopProps & { stepId: string; note?: ReactNode; extra?: ReactNode }) {
  const bare = useContext(BareStageContext);
  if (bare) return null;
  const meta = GAMESHOW_STEP_META[stepId];
  const asks = STEP_ASKS[stepId] || [];
  return (
    <div>
      <div className="gsw-seclabel">Make it with Jewel</div>
      <div className="gsw-jewel">
        <div className="gsw-jhead">
          <div className="gsw-java">✦</div>
          <div><div className="gsw-jt">Jewel</div><div className="gsw-js">Your co-creator</div></div>
        </div>
        <div className="gsw-jmsg">{note ?? meta?.jewelNote}</div>
        <div className="gsw-exlabel">Examples — tap one, or write your own</div>
        <div className="gsw-jchips">
          {asks.map(ask => (
            <button key={ask.say} type="button" className="gsw-jchip" onClick={() => onAsk(ask.say)}>{ask.chip}</button>
          ))}
        </div>
        <button type="button" className="gsw-openjewel" onClick={onOpenJewel}>Write it in Jewel’s box ↓</button>
        {extra && <p className="gsw-jnote">{extra}</p>}
      </div>
    </div>
  );
}

export function StepShell({ stepId, step, children }: { stepId: string; step?: WorkflowStepState; children: ReactNode }) {
  const bare = useContext(BareStageContext);
  const meta = GAMESHOW_STEP_META[stepId];
  if (bare || !meta || !step) return <>{children}</>;
  return (
    <section aria-label={step.label}>
      <div className="gsw-stephead"><span className="gsw-k">{meta.kicker}</span><div className="gsw-display">{step.label}</div></div>
      <p className="gsw-ask">{meta.intro}</p>
      <div className={"gsw-donewhen" + (step.complete ? " met" : "")}>
        <span className="gsw-box">{step.complete ? "✓" : ""}</span>
        <span><b>This step is done when</b> {meta.doneWhen}</span>
      </div>
      {step.complete && <div className="gsw-jcheck">✓ Checked off — {step.checkLine}</div>}
      {children}
    </section>
  );
}

/** Draw-without-repeating over a list's real entries — the picker/card-list behavior, as a demonstration. */
export function DrawDemo({ title, entries, drawnLabel }: { title: string; entries: string[]; drawnLabel: string }) {
  const [remaining, setRemaining] = useState<string[]>(entries);
  const [drawn, setDrawn] = useState<string | null>(null);
  useEffect(() => { setRemaining(entries); setDrawn(null); }, [entries]);
  function draw() {
    if (!remaining.length) return;
    const index = Math.floor(Math.random() * remaining.length);
    setDrawn(remaining[index]);
    setRemaining(remaining.filter((_, i) => i !== index));
  }
  return (
    <div className="gsw-card">
      <h4>{title}</h4>
      <div className="gsw-qcard" style={{ marginTop: 12, boxShadow: "none" }}>
        <div className="gsw-qk">{drawnLabel}</div>
        <div className="gsw-qq" style={{ fontSize: 17 }}>{drawn ?? "Press draw — a card appears here"}</div>
      </div>
      <div className="gsw-chipsrow">
        <button type="button" className="gsw-demobtn gold" onClick={draw} disabled={!remaining.length}>Draw a card</button>
        <span className="gsw-vchip">{remaining.length} left</span>
        <button type="button" className="gsw-jchip" onClick={() => { setRemaining(entries); setDrawn(null); }}>New round</button>
        {!remaining.length && <span className="gsw-demostatus">Pool empty — every card drawn. New round resets it.</span>}
      </div>
    </div>
  );
}

/* ---------------- Step 1 · Plan your show ---------------- */

/** The pictured example stage for an empty project: the site's own
 * Gameshow artwork, so an area demonstrates with a real picture —
 * never a flat gradient void or text placeholders. Labelled as an
 * example wherever it stands in (the Talk stage's own pattern). */
/** The creative-liberty banner, kept exactly as it stood in the legacy
 * workshop: it never stands on a Game Night page. The workshop default
 * that rendered it was removed as unrendered; the banner itself is
 * untouched, pending Jessica's ruling on its authorization. */
export function LibertyBanner({ project }: { project: Project }) {
  return (
    <>
      {project.kind !== "multiplayer" && (
        <div className="gsw-liberty">
          <div className="gsw-lmedal" aria-hidden="true">✦</div>
          <div>
            <div className="gsw-lkick gsw-display">✦ Your creative liberty</div>
            <div className="gsw-ltext">{CREATIVE_LIBERTY_TEXT}</div>
          </div>
          <div className="gsw-lwand" aria-hidden="true">🪄</div>
        </div>
      )}
    </>
  );
}

export function GameshowExampleStage() {
  return <img className="gsw-bg" src="/redesign/kind-gameshow.webp" alt="" />;
}

/** The ready-made shows shelf: each tile is its picture and name —
 * tap one and it is applied to the project, as today. */
export function PlanTemplates({ project, doors, ccssEntitled }: { project: Project; doors: GameshowDoors; ccssEntitled: boolean }) {
  const templates = GAME_TEMPLATES.slice(0, 3);
  // Templates are a creation-start choice (Jessica, 2026-12-12): picked
  // before the creator has any materials, here on the Plan step — never
  // in the Library. "All templates" opens the full catalog right here.
  const [showAllTemplates, setShowAllTemplates] = useState(false);
  return (
    <div>
      <div className="gsw-seclabel" style={{ marginTop: 22 }}>Ready-made shows</div>
      <div className="gsw-shelf">
        {templates.map(template => (
          <button key={template.id} type="button" className="gsw-asset gsw-template-card" onClick={() => doors.applyTemplate(template.id)}>
            <img src="/redesign/kind-gameshow.webp" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            <div className="gsw-shade" />
            <span className="gsw-an">{template.name}</span>
          </button>
        ))}
        <button type="button" className="gsw-asset gsw-template-card" aria-expanded={showAllTemplates} onClick={() => setShowAllTemplates(value => !value)}>
          <img src="/redesign/kind-gameshow.webp" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          <div className="gsw-shade" />
          <span className="gsw-an">{showAllTemplates ? "Fewer templates ↑" : `All ${GAME_TEMPLATES.length} templates →`}</span>
        </button>
      </div>
      {showAllTemplates && <TemplateBrowser project={project} onChoose={doors.applyTemplate} ccssEntitled={ccssEntitled} />}
    </div>
  );
}

/* ---------------- Step 2 · Make your media ---------------- */

const MEDIA_DESCRIPTIONS: Record<string, string> = {
  image: "Backdrop & artwork", video: "Intros & clips — plays", voice: "Announcer lines — press play",
  music: "Theme & beds — press play", sfx: "Buzzers & stings — press play",
};
const WAVE_HEIGHTS = [40, 70, 100, 55, 85, 35, 65, 90, 50, 75, 30, 60];

function AudioDemo({ project, kind, label }: { project: Project; kind: "voice" | "music" | "sfx"; label: string }) {
  const asset = latestAssetOfKind(project, kind);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  if (!asset?.url) {
    return (
      <div className="gsw-card">
        <span className="gsw-vchip gold">{label} · nothing yet</span>
        <div className="gsw-wave" aria-hidden="true">
          {WAVE_HEIGHTS.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
        </div>
      </div>
    );
  }
  return (
    <div className="gsw-card">
      <span className="gsw-vchip gold">{label} · {asset.name}</span>
      <div className={"gsw-wave" + (playing ? " playing" : "")} aria-hidden="true">
        {WAVE_HEIGHTS.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
      </div>
      <div className="gsw-chipsrow">
        <button
          type="button" className="gsw-demobtn"
          onClick={() => { const audio = audioRef.current; if (!audio) return; if (playing) audio.pause(); else void audio.play(); }}
        >{playing ? "⏸ Pause" : "▶ Play it"}</button>
        <span className="gsw-vchip">From your library — the real file</span>
      </div>
      <audio
        ref={audioRef} src={asset.url} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      />
    </div>
  );
}

/** The media demonstrations: one living demo per media kind. On an
 * empty project the image demo stands over the pictured example
 * stage — never an empty frame with text placeholders. */
export function MediaDemos(props: GameshowWorkshopProps & { kind: string; onKindChange: (kind: string) => void }) {
  const { project, kind, onKindChange } = props;
  const [shape, setShape] = useState("16/9");
  const backdrop = backdropAsset(project);
  const video = latestAssetOfKind(project, "video");
  const pending = project.pendingVideos || [];
  const shapeWidth: Record<string, string> = { "16/9": "520px", "9/16": "230px", "1/1": "360px", "4/3": "440px" };
  return (
    <div>
      <div className="gsw-mtypes">
        {GENERATORS.map(generator => (
          <button key={generator.type} type="button" className={"gsw-mtype" + (kind === generator.type ? " on" : "")} onClick={() => onKindChange(generator.type)}>
            <div className="gsw-ic">{generator.icon}</div>
            <div className="gsw-mt">{generator.label}</div>
            <div className="gsw-md">{MEDIA_DESCRIPTIONS[generator.type]}</div>
          </button>
        ))}
      </div>
      <div>
          <span className="gsw-demotag">Live demonstration — try it</span>
          {kind === "image" && (
            <div>
              <div className="gsw-seclabel">{backdrop ? "Image — your backdrop & sign, one piece. Change its shape and watch the frame follow" : "Image — your backdrop & sign will stand here, one piece. Change its shape and watch the frame follow"}</div>
              <div className="gsw-imgframe" style={{ aspectRatio: shape.replace("/", " / "), maxWidth: shapeWidth[shape] || "520px" }}>
                <div className="gsw-stage-visual" style={{ height: "100%" }}>
                  {backdrop?.url
                    ? <img className="gsw-bg" src={backdrop.url} alt="" />
                    : <GameshowExampleStage />}
                  <div className="gsw-inner"><span className="gsw-vchip gold">{backdrop ? `Stage backdrop · ${backdrop.name}` : "Example stage"}</span></div>
                </div>
              </div>
              <div className="gsw-chipsrow">
                <span style={{ fontSize: 13, color: "#948bb3", fontWeight: 600 }}>Shape:</span>
                {[["16/9", "Full overlay · 16:9"], ["9/16", "Portrait · 9:16"], ["1/1", "Square · 1:1"], ["4/3", "4:3"]].map(([value, label]) => (
                  <button key={value} type="button" className={"gsw-vchip" + (shape === value ? " on" : "")} onClick={() => setShape(value)}>{label}</button>
                ))}
                <span className="gsw-vchip">1920 × 1080 canvas</span><span className="gsw-vchip">Starting image · optional</span>
              </div>
            </div>
          )}
          {kind === "video" && (
            <div>
              <div className="gsw-seclabel">Video — your clip, really playing. Length is yours to set</div>
              {video?.url ? (
                <div className="gsw-stage-visual" style={{ maxWidth: 520 }}>
                  <video src={video.url} controls loop playsInline style={{ width: "100%", display: "block", aspectRatio: "16/9", objectFit: "cover", background: "#000" }} />
                  <div className="gsw-inner" style={{ position: "absolute", left: 0, bottom: 0, pointerEvents: "none" }}><span className="gsw-vchip gold">▶ {video.name}</span></div>
                </div>
              ) : (
                <div className="gsw-stage-visual" style={{ maxWidth: 520, minHeight: 220 }}>
                  <GameshowExampleStage />
                  <div className="gsw-shade" />
                  <div className="gsw-inner"><span className="gsw-vchip gold">No video yet</span></div>
                </div>
              )}
              <div className="gsw-chipsrow">
                <span style={{ fontSize: 13, color: "#948bb3", fontWeight: 600 }}>Length:</span>
                <span className="gsw-vchip">5 seconds</span><span className="gsw-vchip">10 seconds</span><span className="gsw-vchip">30 seconds</span>
                <span className="gsw-vchip">Reference image · optional</span><span className="gsw-vchip">Single clip up to 30s</span>
              </div>
              {pending.map(job => (
                <div key={job.videoId} className="gsw-card" style={{ marginTop: 14 }}>
                  <h4>⏳ {job.prompt} — still rendering</h4>
                </div>
              ))}
            </div>
          )}
          {kind === "voice" && (<><div className="gsw-seclabel">Voice — press play and hear your announcer line</div><AudioDemo project={project} kind="voice" label="Voice" /></>)}
          {kind === "music" && (<><div className="gsw-seclabel">Music — press play for your theme</div><AudioDemo project={project} kind="music" label="Music" /></>)}
          {kind === "sfx" && (<><div className="gsw-seclabel">Sound effect — press play and hear it</div><AudioDemo project={project} kind="sfx" label="Sound Effect" /></>)}
      </div>
    </div>
  );
}

/** The media library shelf: the most recent work, stored — plus the
 * upload door, exactly as it works today. The shelf shows the most
 * recent seven first, with an explicit Show all that reveals the rest
 * (library unification, 2026-12-12): no silent cap on a creator's own
 * media. */
export function MediaShelf({ project, doors }: { project: Project; doors: GameshowDoors }) {
  const [showAllMedia, setShowAllMedia] = useState(false);
  const allAssets = project.assets || [];
  const shelf = showAllMedia ? allAssets : allAssets.slice(-7);
  return (
    <div>
      <div className="gsw-seclabel" style={{ marginTop: 22 }}>Your media library — everything you’ve made &amp; uploaded</div>
      <div className="gsw-shelf">
        {shelf.map(asset => {
          const key = asset.storageKey || asset.name;
          // shelf is a slice of project.assets, so indexOf names the
          // exact copy — the duplicate is not the first copy wearing
          // the same key.
          const absoluteIndex = allAssets.indexOf(asset);
          return (
            <div key={`${key}:${absoluteIndex}`} className="gsw-asset-wrap">
              <button type="button" className="gsw-asset" onClick={() => doors.showAsset(key, assetOccurrence(allAssets, absoluteIndex))}>
                <AssetThumbnail asset={asset} kind={assetCategory(asset)} />
                <div className="gsw-shade" />
                <span className="gsw-ak">{assetCategory(asset)}</span>
                <span className="gsw-an">{asset.name}</span>
              </button>
              <button type="button" className="gsw-asset-del" aria-label={`Delete ${asset.name}`} onClick={() => doors.deleteAsset(asset, absoluteIndex)}>Delete</button>
            </div>
          );
        })}
        <button type="button" className="gsw-asset plain" onClick={doors.showSavedWork}>
          <span className="gsw-big">🗂</span>
          <span className="gsw-an" style={{ position: "static", fontWeight: 800, fontSize: 13.5 }}>See everything in your library</span>
        </button>
        {allAssets.length > 7 && (
          <button type="button" className="gsw-asset plain" onClick={() => setShowAllMedia(value => !value)}>
            <span className="gsw-big">{showAllMedia ? "–" : "+"}</span>
            <span className="gsw-an" style={{ position: "static", fontWeight: 800, fontSize: 13.5 }}>{showAllMedia ? `Show less (${allAssets.length} in your library)` : `Show all ${allAssets.length} in your library`}</span>
          </button>
        )}
        <button type="button" className="gsw-asset plain" onClick={doors.upload}>
          <span className="gsw-big">＋</span>
          <span className="gsw-an" style={{ position: "static", fontWeight: 800, fontSize: 13.5 }}>Upload</span>
        </button>
      </div>
      <p className="upload-caption">{UPLOAD_CAPTION}</p>
    </div>
  );
}
