"use client";
import "./stage-review.css";
import BuildOverlayPreview from "./BuildOverlayPreview";
import JewelWandScene from "./JewelWandScene";
import { useState, useEffect, useLayoutEffect, useRef, useMemo, type ReactNode, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { Project, ProjectEvent, ProjectAsset, GameTool } from "../lib/project";
import { titleFromToolSave, YIPPEE_KI_YAY_PROJECT_ID } from "../lib/project";
import { controlLabel, controlButtonStyle, infoTypes } from "../lib/game-tools";
import { isBackgroundMuteSequence } from "../lib/sequences";
import type { CardState } from "../lib/question-cards";
import { cardControl, cardDesign, cardDesignPlacement, cardImagePlacement, cardPhase, isCardTool, withCardDesignPlacement, withCardImagePlacement, yippeeWyrImageBox } from "../lib/question-cards";
import type { YouTubeClipCard, YouTubeState } from "../lib/youtube";
import { safeYoutubePlacement, isYoutubePackageArt } from "../lib/youtube";
import { defaultOverlayResult } from "./CompositionPlayer";
import { stageFitWidth } from "../lib/build-controls";
import { toolHasRealContent, libraryItemCount } from "../lib/tool-content";
import { assetPlaced } from "../lib/asset-filing";
import { mediaKind } from "../lib/board-design";
import { normalizePlacement, movePlacement, resizePlacement, toolShapePlacement } from '../lib/overlay-placement';
import { standingPlacementTypes, standsPlaced } from '../lib/standing-placement';
import { ControlAppearancePreview } from "./RuntimeActionLayers";
import { standsOnOverlay } from "./StandingToolFace";
import YouTubeHostPanel, { YouTubeLiveControls } from "./YouTubeHostPanel";
import TimerValuePicker from "./TimerValuePicker";
import { singleTimerTool, type TimerVideoTarget } from "../lib/timer-controls";
import { RemoteTopBar, controlGlyph } from "./DashboardRemote";
import { reorderVisibleControls } from "../lib/stage-review";

/**
 * Set the Stage — the review spaces (Jessica, 2026-11-04).
 *
 * For gameshow and talk projects, the staging area shows ONLY three
 * things: FIRST and most prominent, in ONE spot at the top, the
 * overlay review and the dashboard review on a toggle — and BELOW
 * that spot, Jewel's conversation (entered through the wand scene,
 * the stage-0 way), so her chat sits under the review area she
 * stages into. Only one review shows at a time, in that one place;
 * nobody scrolls past anything else to find either of them. The
 * reviews are not mock-ups: the overlay review renders the same
 * draft overlay node
 * the published overlay runs, and the dashboard review's buttons
 * fire through the same runtime the published dashboard uses — once
 * a button is wired, pressing it here does exactly what it will do
 * live, and flipping to the Overlay side shows the result. There is
 * no separate Test mode.
 *
 * Adding, staging, wiring and EDITING happen through Jewel (her
 * connections and build changes) — there are no inspector or editor
 * panels on this page at all, and selecting an item opens nothing.
 * What the creator does by hand here is what the review itself
 * invites: in Arrange mode, drag placed items across the overlay
 * review (persisted through the placement model — asset
 * edits.placement, tool config.placement, control overlayResult;
 * for card tools the card DESIGN geometry the card renderer
 * actually reads), and drag dashboard buttons to reorder them
 * (persisted as control order). The Overlay preview itself shows
 * exactly what the audience will see — no staging controls, no
 * drag handles, no resize corners (Jessica, 2026-12-17) — so the
 * drag frames live only in Arrange mode, never on the preview.
 *
 * Legacy projects (older field shapes, default-era controls whose
 * actions the current runtime only flashes for) render exactly as
 * they do in the published surfaces: every control stays on the
 * dashboard, every placed item stays on the overlay, and nothing is
 * stripped, hidden or "fixed" by opening the project here. All saves
 * spread the existing project object, so fields this surface does
 * not know about pass through untouched.
 */

type Placement = { x: number; y: number; width: number; height: number };

/** A drag frame over one placed overlay item: drag the body to move
 *  it, drag ↘ (or use the arrow keys) to resize. A press that does
 *  not move selects the item instead — the same pointer contract as
 *  the placement editor the product already uses, minus its size
 *  panel, so every placed item can be grabbed directly. Movement
 *  past a small threshold is a drag; anything less is a click. */
function StageDragBox({ label, placement, canvasRef, selected, onSelect, onCommit }: {
  label: string;
  placement: Placement;
  canvasRef: RefObject<HTMLElement | null>;
  selected?: boolean;
  onSelect: () => void;
  onCommit: (placement: Placement) => void;
}) {
  const [draft, setDraft] = useState<Placement | null>(null);
  const drag = useRef<{ x: number; y: number; w: number; h: number; start: Placement; resize: boolean; moved: boolean } | null>(null);
  const pending = useRef<Placement | null>(null);
  const value = draft || placement;
  function start(event: ReactPointerEvent<HTMLButtonElement>, resize: boolean) {
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!canvas || !canvas.width || !canvas.height) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pending.current = null;
    drag.current = { x: event.clientX, y: event.clientY, w: canvas.width, h: canvas.height, start: normalizePlacement(placement), resize, moved: false };
  }
  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = drag.current; if (!current) return;
    const dx = (event.clientX - current.x) / current.w * 100, dy = (event.clientY - current.y) / current.h * 100;
    if (Math.abs(event.clientX - current.x) + Math.abs(event.clientY - current.y) > 4) current.moved = true;
    if (!current.moved) return;
    const next = normalizePlacement(current.resize ? resizePlacement(current.start, dx, dy) : movePlacement(current.start, dx, dy));
    pending.current = next; setDraft(next);
  }
  function finish() {
    const current = drag.current; drag.current = null;
    const next = pending.current; pending.current = null;
    setDraft(null);
    if (!current) return;
    if (current.moved && next) { onCommit(next); onSelect(); }
    else if (!current.resize) onSelect();
  }
  function cancel() { drag.current = null; pending.current = null; setDraft(null); }
  function keys(resize: boolean) {
    return (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const delta = event.shiftKey ? 5 : 1;
      const base = normalizePlacement(placement);
      const changes: Record<string, Placement> = resize
        ? { ArrowLeft: { ...base, width: base.width - delta }, ArrowRight: { ...base, width: base.width + delta }, ArrowUp: { ...base, height: base.height - delta }, ArrowDown: { ...base, height: base.height + delta } }
        : { ArrowLeft: { ...base, x: base.x - delta }, ArrowRight: { ...base, x: base.x + delta }, ArrowUp: { ...base, y: base.y - delta }, ArrowDown: { ...base, y: base.y + delta } };
      if (changes[event.key]) { event.preventDefault(); onCommit(normalizePlacement(changes[event.key])); onSelect(); }
    };
  }
  return (
    <div className={"sr-dragbox" + (selected ? " selected" : "")} style={{ left: value.x + "%", top: value.y + "%", width: value.width + "%", height: value.height + "%" }}>
      <button type="button" className="sr-dragbox-move" aria-label={`Move ${label}`} aria-pressed={selected}
        onPointerDown={e => start(e, false)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onKeyDown={keys(false)}>
        <span>{label} · drag to move</span>
      </button>
      <button type="button" className="sr-dragbox-resize" aria-label={`Resize ${label}`}
        onPointerDown={e => start(e, true)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onKeyDown={keys(true)}>↘</button>
    </div>
  );
}

type Props = {
  jewelPanel: ReactNode;
  onEnterJewel: () => void;
  sequenceRunning: boolean;
  sequenceError: string;
  onStopSequence: () => void;
  onResetGame?: () => void;
  // Reset Turn (Jessica, 2026-12-21): the host pushes this at the
  // end of each turn to bring the overlay back to the beginning of
  // a turn. One press, no confirmation — the host needs it fast
  // between turns — and it never touches the scoreboards or the
  // game itself. Shown next to Reset game, never called Reset Game.
  onResetTurn?: () => void;
  cardStates: Record<string, CardState>;
  // Whether the looping background video's sound is muted right
  // now (Jessica, 2026-12-20 18:58 CST). The "Mute background"
  // button used to read its state from this — "Mute background"
  // while the sound is on, "Unmute background" while it is muted.
  // The button itself is gone from the dashboard (Jessica,
  // 2026-12-22), so this is kept only as state for the runtime
  // flag, which still exists and still works.
  backgroundMuted?: boolean;
  // The timer's actual current target — where the timer video plays
  // ('question' for the dynamite spot, 'clip' for the clip card) —
  // when the dashboard knows it (staging passes the runtime timer's
  // target). The Question/Clip toggle shows this, not always
  // Question, so the buttons and the real timer location stay in
  // sync across a remount (Jessica, 2026-12-20). Absent on the
  // published dashboard, whose timer state lives on the server.
  timerTarget?: TimerVideoTarget;
  // Ids of controls with a live run on the overlay right now. While
  // a control's own run is showing, its appearance preview stands
  // down: the run IS the appearance, and rendering both left a
  // second copy standing at the fired position after a drag commit
  // moved the preview to the new one (the ghost card, 2026-11-04).
  liveControlIds?: string[];
  onSelect: (selection: { kind: string; id: string } | null) => void;
  focusControl?: { id: string; request: number } | null;
  project: Project;
  onChange: (project: Project) => void;
  overlay: ReactNode;
  onTrigger: (control: ProjectEvent) => void;
  onWorkshop: () => void;
  onYoutubeCommand: (command: Record<string, unknown>) => Promise<YouTubeState>;
  youtubeState: YouTubeState | null;
  youtubeFeedback: { playbackId: string; status: string; errorCode?: number } | null;
  dashboardExtras?: (toolId?: string) => ReactNode;
  // The live host panels that sit in the TOP zone with the show
  // keys (Jessica, 2026-12-21 13:23 CST): the sound board and the
  // scoreboard, so the host never scrolls mid-game to reach them.
  // The rest of the tool panels stay below with the YouTube search
  // and staging area, where scrolling is fine.
  dashboardTopExtras?: (toolId?: string) => ReactNode;
  // The scoring panel (GameInfoHostPanel — the scoreboard) rides
  // INSIDE the overlay-controls box (Jessica, 2026-12-21 20:07–
  // 20:08 CST): she asked for the scoring in the box with the
  // overlay controls, and for the timer buttons there too, keeping
  // the scoring buttons small so both fit. The sound board stays
  // in its own box beside this one, through dashboardTopExtras.
  dashboardScoreboard?: (toolId?: string) => ReactNode;
  feedback?: string;
  ccssEntitled?: boolean;
  /** Open the project's full Library drawer (library unification). */
  onOpenLibrary?: () => void;
};

export default function StageReview({ jewelPanel, onEnterJewel, sequenceRunning, sequenceError, onStopSequence, onResetGame, onResetTurn, cardStates, backgroundMuted = false, timerTarget, liveControlIds, onSelect, focusControl, project, onChange, overlay, onTrigger, onWorkshop, onYoutubeCommand, youtubeState, youtubeFeedback, dashboardExtras, dashboardTopExtras, dashboardScoreboard, feedback, ccssEntitled = false, onOpenLibrary }: Props) {
  const currentProject = useRef(project); currentProject.current = project;
  const save = (next: Project) => { currentProject.current = next; onChange(next); };
  // The two reviews share ONE spot, on a toggle (Jessica's
  // corrections, 2026-11-04): only the chosen side renders, in the
  // same place — the first, most prominent thing on the page, with
  // Jewel's conversation below it. The runtime behind both
  // sides is the page's shared draft runtime, so a dashboard press
  // lands on the overlay whether or not the Overlay side is the one
  // showing — flip the toggle to see it.
  const [reviewSide, setReviewSide] = useState<"overlay" | "dashboard">("overlay");
  // The Overlay side has two modes (Jessica, 2026-12-17): Preview
  // shows exactly what the audience will see — no staging controls,
  // no drag handles, no resize corners — and Arrange is the staging
  // editor, where every placed item carries its drag frame. Preview
  // is the default, so a host who just pressed a dashboard button
  // sees the result clean, exactly as the audience will; Arrange
  // is one tap away when something needs moving.
  const [arranging, setArranging] = useState(false);
  // The global Ask Jewel launcher (the root layout's support bubble)
  // is a second Jewel door floating at the bottom of the page. This
  // page already IS Jewel's conversation, so the launcher leaves
  // while the review surface is mounted.
  useEffect(() => {
    const body = window.document?.body; if (!body) return;
    const previous = body.dataset.stageReview;
    body.dataset.stageReview = "true";
    return () => {
      if (previous === undefined) delete body.dataset.stageReview;
      else body.dataset.stageReview = previous;
    };
  }, []);
  const [selection, setSelection] = useState<{ kind: "asset" | "tool" | "control"; id: string } | null>(null);
  useEffect(() => onSelect(selection), [selection, onSelect]);
  useEffect(() => {
    if (!selection) return;
    const exists = selection.kind === 'control' ? (project.controls || []).some(c => c.id === selection.id)
      : selection.kind === 'tool' ? (project.gameTools || []).some(t => t.id === selection.id)
      : (project.assets || []).some(a => (a.storageKey || a.name) === selection.id);
    if (!exists) setSelection(null);
  }, [selection, project.controls, project.gameTools, project.assets]);
  useEffect(() => { if (focusControl) setSelection({ kind: 'control', id: focusControl.id }); }, [focusControl]);
  const [resetConfirm, setResetConfirm] = useState(false);
  // Reset wording follows the kind (kind purity, Jessica, 2026-12-12):
  // a talk show or radio show resets its "show" — never its "game".
  // A gameshow keeps "game". No reset ever asks about the wheel
  // (Jessica, 2026-12-20): it is set the way it is going to be set.
  const resetIsShow = project.kind === "talk" || project.kind === "radio";

  // Measured stage fit, the same helper and contract Build Space uses:
  // the widest 16:9 frame that still fits inside the review canvas.
  const overlayCanvasRef = useRef<HTMLElement>(null);
  const stageFrameRef = useRef<HTMLDivElement>(null);
  const [fittedStageWidth, setFittedStageWidth] = useState<number | null>(null);
  const placedFitCount = (project.assets || []).filter(a => assetPlaced(a)).length + (project.gameTools || []).filter(t => t.inOverlayBuild).length;
  useLayoutEffect(() => {
    const canvas = overlayCanvasRef.current; if (!canvas) return;
    const view = canvas.ownerDocument.defaultView; if (!view) return;
    const measure = () => {
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      if (!view.matchMedia?.('(min-width: 1000px)').matches) { setFittedStageWidth(previous => previous === null ? previous : null); return; }
      const canvasStyle = view.getComputedStyle(canvas);
      const contentWidth = canvas.clientWidth - (parseFloat(canvasStyle.paddingLeft) || 0) - (parseFloat(canvasStyle.paddingRight) || 0);
      const contentHeight = canvas.clientHeight - (parseFloat(canvasStyle.paddingTop) || 0) - (parseFloat(canvasStyle.paddingBottom) || 0);
      let siblingsHeight = 0;
      for (const child of Array.from(canvas.children)) {
        if (child.classList.contains('stage')) continue;
        const childStyle = view.getComputedStyle(child);
        siblingsHeight += child.getBoundingClientRect().height + (parseFloat(childStyle.marginTop) || 0) + (parseFloat(childStyle.marginBottom) || 0);
      }
      const next = stageFitWidth(contentWidth, contentHeight, siblingsHeight);
      if (next !== undefined) setFittedStageWidth(previous => previous === next ? previous : next);
    };
    measure();
    const Observer = view.ResizeObserver; if (!Observer) return;
    const observer = new Observer(measure); observer.observe(canvas);
    return () => observer.disconnect();
  }, [placedFitCount, reviewSide]);

  const key = (asset: ProjectAsset) => asset.storageKey || asset.name;
  const assetsByKey = useMemo(() => new Map((project.assets || []).map(a => [key(a), a])), [project.assets]);
  const controls = project.controls || [];
  const visibleControls = useMemo(() => controls.filter(c => !c.sequenceOnly && !isBackgroundMuteSequence(project, c)), [controls, project]);
  const control = selection?.kind === "control" ? controls.find(c => c.id === selection.id) : undefined;
  const asset = selection?.kind === "asset" ? assetsByKey.get(selection.id) : control?.action.startsWith("asset.show.") ? assetsByKey.get(control.action.slice(11)) : undefined;
  const tool = (project.gameTools || []).find(t => selection?.kind === "tool" ? t.id === selection.id : control?.toolIds?.includes(t.id));
  const hasVisualResult = control?.action !== 'sequence' && !!control && tool?.type !== 'youtube' && !control.action.startsWith("result.hide.") && (!asset || mediaKind(asset) !== "audio");
  const youtube = (project.gameTools || []).find(t => t.type === "youtube" && t.enabled);
  // The ONE timer this dashboard shows controls for (Jessica,
  // 2026-12-18: one timer, one button, one value): a document
  // with a second enabled countdown tool rendered a second
  // picker with a different value, so the picker below is one
  // per project, never one per countdown tool.
  const timerTool = singleTimerTool(project);
  // The remote's second zone: the tool panels (host panels from
  // the page's extras, wheel panels, the YouTube module). The zone
  // caption renders only when at least one panel will. The YouTube
  // module is always on the dashboard while an enabled YouTube tool
  // exists (Jessica, 2026-12-17): the video card lives on the
  // dashboard all the time, to be pushed to the overlay every time
  // a video is added — it is never gated behind opening it.
  const hasToolPanels = (project.gameTools || []).some(t => t.enabled && (
    (t.inOverlayBuild && (infoTypes.includes(t.type) || t.type === "random-picker"))
    || t.type === "question-card" || t.type === "blank-card"
    || (t.inToolbox && t.type === "wheel" && toolHasRealContent(project, t))
  )) || Boolean(youtube);

  // The save paths are the existing ones (the same helpers the old
  // Build Space inspector used): every update spreads the current
  // project, so anything this surface does not touch — including
  // fields from older versions of the app — is preserved as-is.
  function saveTool(next: GameTool) {
    const current = currentProject.current;
    const p = next.config.placement as { x: number; y: number; width: number; height: number } | undefined;
    const placement = p ? toolShapePlacement(p, String((next.config.appearance as Record<string, unknown> | undefined)?.shape || '')) : undefined;
    const updated = placement ? { ...next, config: { ...next.config, placement } } : next;
    save({ ...current, name: titleFromToolSave(current, updated), gameTools: (current.gameTools || []).map(t => t.id === next.id ? updated : t), controls: placement ? (current.controls || []).map(c => c.toolIds?.length === 1 && c.toolIds[0] === next.id ? { ...c, overlayResult: { ...(c.overlayResult || defaultOverlayResult), ...placement } } : c) : (current.controls || []) });
  }
  function updateControl(id: string, patch: Partial<ProjectEvent>) {
    const current = currentProject.current, target = (current.controls || []).find(c => c.id === id), t = target?.toolIds?.length === 1 ? (current.gameTools || []).find(t => t.id === target.toolIds![0]) : undefined;
    if (patch.overlayResult && t && t.type !== 'youtube') {
      const placement = normalizePlacement(patch.overlayResult);
      // Card tools render from their card DESIGN geometry, never from
      // config.placement or overlayResult — a drag that writes only
      // those two moves the preview in-session and snaps back on
      // reload. Write the design too (config.placement is still
      // synced, so saveTool's control-result sync keeps every view
      // of the card in agreement).
      if (isCardTool(t)) { saveTool(withCardDesignPlacement({ ...t, config: { ...t.config, placement } }, placement)); return; }
      saveTool({ ...t, config: { ...t.config, placement } }); return;
    }
    save({ ...current, controls: (current.controls || []).map(c => c.id === id ? { ...c, ...patch } : c) });
  }
  function updateAsset(id: string, patch: Partial<ProjectAsset>) { const current = currentProject.current; save({ ...current, assets: (current.assets || []).map(a => key(a) === id ? { ...a, ...patch } : a) }); }

  // ---- Dashboard drag-to-reorder -------------------------------------
  // A press that stays put is a click and FIRES the button, exactly as
  // published. Movement past the threshold becomes a drag: the button
  // can be carried to a new slot, and releasing writes the new order
  // (visible buttons only; hidden sequence steps keep their slots).
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const buttonDrag = useRef<{ id: string; x: number; y: number; moved: boolean; over: number } | null>(null);
  const suppressClick = useRef(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  function indexAtPoint(x: number, y: number) {
    let best = visibleControls.length - 1, bestDist = Infinity;
    visibleControls.forEach((c, i) => {
      const el = buttonRefs.current.get(c.id); if (!el) return;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { best = i; bestDist = -1; }
      else if (bestDist >= 0) {
        const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { bestDist = dist; best = i; }
      }
    });
    return best;
  }
  function buttonPointerDown(event: ReactPointerEvent<HTMLButtonElement>, c: ProjectEvent, index: number) {
    if (event.button !== 0) return;
    buttonDrag.current = { id: c.id, x: event.clientX, y: event.clientY, moved: false, over: index };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function buttonPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = buttonDrag.current; if (!drag) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    if (!drag.moved) { drag.moved = true; setDraggingId(drag.id); }
    drag.over = indexAtPoint(event.clientX, event.clientY);
    setDragOver(drag.over);
  }
  function buttonPointerUp() {
    const drag = buttonDrag.current; buttonDrag.current = null;
    setDraggingId(null); setDragOver(null);
    if (!drag || !drag.moved) return;
    suppressClick.current = true;
    const from = visibleControls.findIndex(c => c.id === drag.id);
    if (from < 0) return;
    const list = visibleControls.filter(c => c.id !== drag.id);
    list.splice(Math.max(0, Math.min(list.length, drag.over)), 0, visibleControls[from]);
    if (list.some((c, i) => c.id !== visibleControls[i].id)) {
      const current = currentProject.current;
      save({ ...current, controls: reorderVisibleControls(current.controls || [], list.map(c => c.id)) });
    }
  }
  function buttonPointerCancel() { buttonDrag.current = null; setDraggingId(null); setDragOver(null); }

  const placedAssets = (project.assets || []).filter(a => assetPlaced(a) && a.url && a.role !== "background" && mediaKind(a) !== "audio" && !isYoutubePackageArt(a.url));
  const placedBoards = (project.gameTools || []).filter(t => t.enabled && t.inOverlayBuild && (t.type === "blank-board" || t.type === "trivia-board"));
  // Standing games get their own drag frames, always present like
  // the boards' and assets' — before this they could only be
  // dragged after selecting them through their dashboard button
  // (which also fires the game), and the frame then sat at the
  // generic default while the game itself stood centered, so the
  // visible game could not be grabbed at all.
  const standingDragTools = (project.gameTools || []).filter(t => standingPlacementTypes.includes(t.type) && standsPlaced(t));
  const toolPlacement = (t: GameTool): Placement => {
    const p = (t.config.placement || {}) as Partial<Placement>;
    return normalizePlacement({ x: p.x ?? 15, y: p.y ?? 15, width: p.width ?? 70, height: p.height ?? 60 });
  };

  return (
    <section className="stage-review" aria-label="Set the Stage review spaces">
      <div className="stage-review-spot">
        <div className="sr-review-toggle" role="tablist" aria-label="Choose a review area">
          <button type="button" role="tab" aria-selected={reviewSide === "overlay"} className={reviewSide === "overlay" ? "active" : ""} onClick={() => setReviewSide("overlay")}>Overlay</button>
          <button type="button" role="tab" aria-selected={reviewSide === "dashboard"} className={reviewSide === "dashboard" ? "active" : ""} onClick={() => setReviewSide("dashboard")}>Dashboard</button>
          {onOpenLibrary && <button type="button" className="build-btn" onClick={onOpenLibrary}>📚 Library ({libraryItemCount(project)})</button>}
        </div>
        {reviewSide === "overlay" ? (
        <section ref={overlayCanvasRef} role="tabpanel" className="sr-canvas assembly-canvas" aria-label="Overlay review">
          <div className="sr-review-head"><h3>Overlay review</h3><span>{arranging ? "Arrange mode — drag anything to move it, drag the corner to resize." : "Exactly what your audience will see."}</span><button type="button" className="sr-arrange-toggle" aria-pressed={arranging} onClick={() => setArranging(value => !value)}>{arranging ? "Done arranging" : "Arrange positions"}</button></div>
          <div className="stage" style={fittedStageWidth ? { width: fittedStageWidth } : undefined}>
            <BuildOverlayPreview>
              {overlay}
              {tool && !control && !(infoTypes.includes(tool.type) && cardStates[tool.id] && !cardStates[tool.id].cleared) && !['question-card', 'blank-card', 'card-list', 'youtube', 'random-picker'].includes(tool.type) && !standsOnOverlay(tool) && (
                <ControlAppearancePreview state={cardStates[tool.id]} states={cardStates} control={{ id: 'editing-' + tool.id, label: tool.name, detail: 'Editing preview', action: `tool.${tool.id}`, toolIds: [tool.id], overlayResult: { ...defaultOverlayResult, ...(tool.config.placement as Partial<typeof defaultOverlayResult> || {}) } }} project={project} />
              )}
              {control && hasVisualResult && !liveControlIds?.includes(control.id) && !(tool && infoTypes.includes(tool.type) && cardStates[tool.id] && !cardStates[tool.id].cleared) && (!cardControl(control.action) || (tool && infoTypes.includes(tool.type))) && (
                <ControlAppearancePreview state={tool ? cardStates[tool.id] : undefined} states={cardStates} control={{ ...control, overlayResult: control.overlayResult || defaultOverlayResult }} project={project} />
              )}
            </BuildOverlayPreview>
            {/* The drag layer is the staging editor: it renders only
                in Arrange mode. The preview above shows exactly what
                the audience will see — no handles, no resize corners,
                no staging controls (Jessica, 2026-12-17). */}
            {arranging && (<div ref={stageFrameRef} className="sr-draglayer">
              {placedAssets.map(a => (
                <StageDragBox key={key(a)} label={a.name} canvasRef={stageFrameRef}
                  placement={a.edits?.placement ? normalizePlacement(a.edits.placement) : { x: 57, y: 34, width: 38, height: 58 }}
                  selected={selection?.kind === "asset" && selection.id === key(a)}
                  onSelect={() => setSelection({ kind: "asset", id: key(a) })}
                  onCommit={placement => updateAsset(key(a), { edits: { ...a.edits, placement } })} />
              ))}
              {placedBoards.map(t => (
                <StageDragBox key={t.id} label={t.name} canvasRef={stageFrameRef}
                  placement={toolPlacement(t)}
                  selected={selection?.kind === "tool" && selection.id === t.id}
                  onSelect={() => setSelection({ kind: "tool", id: t.id })}
                  onCommit={placement => saveTool({ ...currentProject.current.gameTools.find(x => x.id === t.id)!, config: { ...currentProject.current.gameTools.find(x => x.id === t.id)!.config, placement } })} />
              ))}
              {standingDragTools.map(t => (
                <StageDragBox key={'standing-' + t.id} label={t.name} canvasRef={stageFrameRef}
                  placement={toolPlacement(t)}
                  selected={selection?.kind === "tool" && selection.id === t.id}
                  onSelect={() => setSelection({ kind: "tool", id: t.id })}
                  onCommit={placement => saveTool({ ...currentProject.current.gameTools.find(x => x.id === t.id)!, config: { ...currentProject.current.gameTools.find(x => x.id === t.id)!.config, placement } })} />
              ))}
              {/* The countdown timer has NO drag frame here (Jessica,
                  2026-12-17/18): it is glued to the dynamite box on
                  the question-card frame — 173x56 at (874, 937) —
                  and cannot be moved, shifted, or bumped off it,
                  in staging or anywhere else. Only the time value
                  is editable (the timer's own editor); placement,
                  size, and position are locked. The live overlay
                  renders it at that spot whenever the frame is up,
                  whatever any saved placement says. */}
              {/* A showing card image (a Would You Rather image draw) gets
                  its own drag frame, so the host can resize it by
                  click-and-pull in staging (Jessica, 2026-12-17: sizing
                  is a basic function, available via drag and drop and
                  click and pull). Card tools are excluded from the
                  selected-tool frame above, and a sequence control has
                  no visual-result frame, so without this the drawn
                  image had no handle at all — the host could not grab
                  it to make it smaller. The frame commits the size
                  into the tool's card-image placement, so it persists
                  after save; the image's default is the frame's black
                  center. Only a showing image gets a frame — there is
                  nothing to grab before a draw. LOCKED (Jessica,
                  2026-12-18): an image drawn on the Yippee frame has
                  NO drag frame — its size is the locked
                  YIPPEE_WYR_IMAGE_BOX, permanently set, the same for
                  every image, not adjustable per image — so a host
                  dragging here would change nothing on the overlay.
                  The handle below stays only for a draw that never
                  named the frame. */}
              {(project.gameTools || []).filter(t => t.enabled && t.inOverlayBuild && (t.type === 'question-card' || t.type === 'random-picker')).map(t => {
                const st = cardStates[t.id];
                if (!st || !st.selectedAssetKey) return null;
                if (cardPhase(project, t, st) === 'hidden') return null;
                if (yippeeWyrImageBox(project, cardDesign(t))) return null;
                return (
                  <StageDragBox key={'card-image-' + t.id} label={t.name + ' image'} canvasRef={stageFrameRef}
                    placement={cardImagePlacement(t)}
                    selected={selection?.kind === "tool" && selection.id === t.id}
                    onSelect={() => setSelection({ kind: "tool", id: t.id })}
                    onCommit={placement => { const current = currentProject.current.gameTools.find(x => x.id === t.id)!; saveTool(withCardImagePlacement(current, placement)); }} />
                );
              })}
              {tool && tool.type !== 'youtube' && tool.type !== 'question-card' && tool.type !== 'blank-card' && tool.type !== 'random-picker' && tool.type !== 'countdown' && tool.inOverlayBuild && !placedBoards.some(t => t.id === tool.id) && !standingDragTools.some(t => t.id === tool.id) && (
                <StageDragBox key={'tool-' + tool.id} label={tool.name} canvasRef={stageFrameRef}
                  placement={toolPlacement(tool)}
                  selected
                  onSelect={() => setSelection({ kind: "tool", id: tool.id })}
                  onCommit={placement => saveTool({ ...currentProject.current.gameTools.find(x => x.id === tool.id)!, config: { ...currentProject.current.gameTools.find(x => x.id === tool.id)!.config, placement } })} />
              )}
              {control && hasVisualResult && (
                <StageDragBox key={'control-' + control.id} label={control.label} canvasRef={stageFrameRef}
                  placement={isCardTool(tool) ? cardDesignPlacement(tool!) : normalizePlacement(control.overlayResult || defaultOverlayResult)}
                  selected
                  onSelect={() => setSelection({ kind: "control", id: control.id })}
                  onCommit={placement => updateControl(control.id, { overlayResult: { ...(control.overlayResult || defaultOverlayResult), ...placement } })} />
              )}
            </div>)}
          </div>
          {!(project.assets || []).some(a => assetPlaced(a)) && !(project.gameTools || []).some(t => t.inOverlayBuild) && !controls.length && (
            <p className="sr-empty">Nothing staged yet — ask Jewel to place your background and your first items, and they will appear here exactly as your audience will see them.</p>
          )}
          {!(project.assets || []).some(a => assetPlaced(a)) && !(project.gameTools || []).some(t => t.inOverlayBuild) && controls.length > 0 && (
            <p className="sr-empty">Your buttons are ready — press one on the dashboard review and its result appears here. A background is optional; ask Jewel to add one anytime.</p>
          )}
        </section>
        ) : (
        <section role="tabpanel" className="sr-canvas assembly-canvas" aria-label="Dashboard review">
          <div className="sr-review-head"><h3>Dashboard review</h3><span>Your host controls — press them: they work here exactly as they will live. Drag a button to reorder it. To change a button, ask Jewel below.</span></div>
          {/* The dashboard is a remote control for the overlay
              (Jessica, 2026-11-04): the review wears the same
              remote body the published host dashboard wears —
              same chrome, same keys, same panels, shared through
              components/DashboardRemote — because this surface IS
              that dashboard before publish, not a picture of it. */}
          <div className="dash-remote">
          <RemoteTopBar name={project.name} />
          {sequenceRunning && <button type="button" className="dash-stop" onClick={onStopSequence}>Stop sequence</button>}
          {onResetGame && (
            <div className="build-reset-row">
              {onResetTurn && <button type="button" onClick={onResetTurn}>Reset turn</button>}
              {!resetConfirm ? (
                <button type="button" onClick={() => setResetConfirm(true)}>{resetIsShow ? "Reset show" : "Reset game"}</button>
              ) : (
                <div role="alert" className="build-reset-confirm">
                  <p>{resetIsShow ? "Reset the whole show to its opening? Everything showing will clear, and every tool goes back to its starting state." : "Reset the whole game to its opening? Everything showing will clear, and every tool goes back to its starting state."}</p>
                  <div className="build-reset-actions">
                    <button type="button" onClick={() => { setResetConfirm(false); onResetGame(); }}>{resetIsShow ? "Yes, reset show" : "Yes, reset game"}</button>
                    <button type="button" onClick={() => setResetConfirm(false)}>{resetIsShow ? "Keep going" : "Keep playing"}</button>
                  </div>
                </div>
              )}
            </div>
          )}
          {/* The little display screen that tells what the wheel
              drew (Jessica, 2026-12-21 20:10 CST): it sits below
              Reset Turn / Reset Game and above the control boxes,
              and it always stays in the layout, even when empty. */}
          <div role="status" aria-live="polite" className="dash-screen">{sequenceError || feedback}</div>
          <div className="dashboard-canvas">
            {!visibleControls.length && !dashboardExtras && !dashboardTopExtras && !dashboardScoreboard && <p className="sr-empty">No buttons yet — ask Jewel to put your first control here.</p>}
            {/* The top of the remote: little remote-control boxes
                (Jessica, 2026-12-21 17:29–17:33 CST). One box, one
                control group: the overlay controls in their box
                beside the sound board's box on the top row — all
                small and tight, so the whole control block fits on
                one page with no scrolling and no overlapping
                buttons. (Jessica, 2026-12-21 20:06–20:08 CST):
                the scoreboard rides INSIDE the overlay controls
                box, its buttons kept small. (Jessica, 2026-12-22):
                the sound board box is cut down to end right below
                its pads, and the timer-value picker sits in the
                right column below the sound board, in the space
                that was empty inside the stretched sound board
                box — under "Gamer Timer settings". The YouTube
                search and staging area stays below — scrolling to
                set it up is fine — but nothing the host presses
                mid-game lives down there. Nothing is removed,
                only shrunk. */}
            <div className="dash-top-controls" aria-label="Live host controls — everything at hand">
            <div className="dash-control-box" aria-label="Overlay controls">
            {visibleControls.length > 0 && <div className="dash-zone-label" aria-hidden="true">Show controls</div>}
            <div className="dashboard-preview-buttons sr-buttons">
              {visibleControls.map((c, index) => {
                const glyph = controlGlyph(project, c);
                return (
                <div key={c.id} className={"sr-buttonwrap" + (draggingId === c.id ? " dragging" : "") + (dragOver === index && draggingId !== c.id ? " drop-target" : "")}>
                  <button type="button" style={controlButtonStyle(c)} aria-pressed={control?.id === c.id}
                    ref={el => { if (el) buttonRefs.current.set(c.id, el); else buttonRefs.current.delete(c.id); }}
                    onPointerDown={e => buttonPointerDown(e, c, index)}
                    onPointerMove={buttonPointerMove}
                    onPointerUp={buttonPointerUp}
                    onPointerCancel={buttonPointerCancel}
                    onClick={() => {
                      if (suppressClick.current) { suppressClick.current = false; return; }
                      // Firing a button also points the overlay review
                      // at its result: flip to the Overlay side and the
                      // result shows clean, exactly as the audience
                      // will see it — the drag frame waits in Arrange
                      // mode, never on the preview itself (Jessica,
                      // 2026-12-17), so a host who wants to move the
                      // result switches to Arrange positions.
                      // (The flip was missing: the comment said it
                      // happened, the code only selected the button —
                      // so a draw sat live in state while the tester
                      // was still looking at the Dashboard side, and
                      // only appeared later. Jessica, 2026-12-17.)
                      setReviewSide("overlay");
                      setSelection({ kind: "control", id: c.id });
                      onTrigger(c);
                    }}>
                    {glyph && <span className="dash-glyph" aria-hidden="true">{glyph}</span>}
                    <span className="dash-key-text">{controlLabel(project, c, cardStates)}</span>
                  </button>
                </div>
                );
              })}
            </div>
            {/* The clip Play/Pause key (Jessica, 2026-12-21): the
                one control for a clip that is up, next to the show
                keys — never a Stop & Hide key, the Clip Card button
                above is what hides the card. It controls only the
                clip video, never the timer. */}
            {youtube && <><div className="dash-zone-label" aria-hidden="true">Clip</div><YouTubeLiveControls onCommand={onYoutubeCommand} previewState={youtubeState} previewFeedback={youtubeFeedback} /></>}
            {/* The scoring panel (Jessica, 2026-12-21 20:07–20:08
                CST): the scoreboard rides in this box, its own
                buttons kept small. The timer buttons ride in the
                right column below the sound board (Jessica,
                2026-12-22). The sound board stays in its own box
                beside this one. */}
            {dashboardScoreboard?.()}
            </div>
            {/* The right column (Jessica, 2026-12-22): the sound
                board box is cut down to end right below its pads,
                and the timer-value picker sits below it in the
                space that was empty inside the stretched sound
                board box — so the host reaches the timer without
                scrolling, and the sound board box has no empty
                space inside it. */}
            <div className="dash-right-column">
            {dashboardTopExtras?.()}
            {/* The timer-value picker (Jessica, 2026-12-18; always
                on the dashboard since 2026-12-20): the host picks
                5/10/15/20/30 here, and the single timer button then
                starts and pauses it. It used to appear only while a
                question card was showing, so it vanished the moment
                the last card cleared — and the picker is the only way
                to set the value, so the host could not set it before
                calling a card or between cards. It is always on the
                dashboard now, whenever the timer tool exists. The
                picker renders nothing for a timer with no value
                buttons, so other projects are untouched. It sits in
                the right column below the sound board, under
                "Gamer Timer settings" (Jessica, 2026-12-21 20:06
                CST — her exact words for the label). */}
            {timerTool && (<><div className="dash-zone-label" aria-hidden="true">Gamer Timer settings</div><TimerValuePicker key={timerTool.id} project={project} tool={timerTool} onTrigger={onTrigger} target={timerTarget} /></>)}
            </div>
            </div>
            {youtube && (
              <div className="youtube-draft-testing">
                <p>Private search stays on this dashboard. Choose a video, then send it to the overlay when ready.</p>
                <YouTubeHostPanel canShow={true} hideDirectOverlayControls={project.id === YIPPEE_KI_YAY_PROJECT_ID} hideLiveControls={project.id === YIPPEE_KI_YAY_PROJECT_ID} onCommand={onYoutubeCommand} previewState={youtubeState} previewFeedback={youtubeFeedback} placement={safeYoutubePlacement(youtube.config.placement)} card={youtube.config.clipCard as YouTubeClipCard | undefined} onCardChange={card => onChange({ ...project, gameTools: (project.gameTools || []).map(t => t.id === youtube.id ? { ...t, config: { ...t.config, clipCard: card } } : t) })} />
              </div>
            )}
            {hasToolPanels && <div className="dash-zone-label" aria-hidden="true">Tool panels</div>}
            {dashboardExtras?.()}
          </div>
          </div>
        </section>
        )}
      </div>
      <div className="stage-review-jewel">
        <JewelWandScene onEnter={onEnterJewel} />
        {jewelPanel}
      </div>
    </section>
  );
}
