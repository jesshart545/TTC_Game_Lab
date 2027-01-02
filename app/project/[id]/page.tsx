"use client";
import { timerAction } from "../../../lib/timer-controls";
import { VIDEO_DURATIONS } from "../../../lib/video-duration";
import { canUseCityCrimeScene } from "../../../lib/city-crime-scene-access";
import { UPLOAD_ACCEPT, UPLOAD_CAPTION } from "../../../lib/upload-caption";
import { imageLayout } from "../../../lib/image-layout";

import { useSupportBridge, requestResearchOpen, requestJewelOpen, type SupportTurn, type SupportTaskResult } from "../../../lib/support-client";
import { checkedAssistantMediaAction } from "../../../lib/assistant-media-actions";
import { runEditLayerChain, type EditVideoAction, type EditLayerOutcome } from "../../../lib/edit-layer-chain";
import { pollForEditedVideoUrl } from "../../../lib/video-edit-poll";
import { resolveVoiceReference } from "../../../lib/voice-reference";
import { backgroundContext, wantsBackgroundMatch } from "../../../lib/ai-background-context";

import CompactConversation from "../../../components/CompactConversation";
import BoardDesigner, { BoardArtwork } from "../../../components/BoardDesigner";
import {mediaKind, nextBoardPuzzle} from "../../../lib/board-design";
import OverlayAsset from "../../../components/OverlayAsset";
import QuestionCardEditor from "../../../components/QuestionCardEditor";
import QuestionHostPanel from "../../../components/QuestionHostPanel";
import GoogleSearch from "../../../components/GoogleSearch";
import {createCardSystem, withQuestionCardFrame} from "../../../lib/question-cards";
import { uniqueTriviaListName } from "../../../lib/trivia-list-name";
import BuildSpace, { type BuildEntryRequest } from "../../../components/BuildSpace";
import StageReview from "../../../components/StageReview";
import ProjectLibraryDrawer from "../../../components/ProjectLibraryDrawer";
import GameNightShare from "../../../components/GameNightShare";
import ProjectWorkflowNav from "../../../components/ProjectWorkflowNav";
import WorkflowEntryGuide from "../../../components/WorkflowEntryGuide";
import { workshopGuidance, type WorkshopIntent } from "../../../lib/workshop-guidance";
import { hasExistingEntryAction, readEntryStages, rememberEntryStages, type EntryStages } from "../../../lib/first-step-guidance";
import AssetFolders from "../../../components/AssetFolders";
import { instantiateTemplateTools } from "../../../lib/game-templates";
import { assetCategory, categoryMatchesFilter } from "../../../lib/asset-folders";
import { assetPlaced, fileEditedCopy, fileGeneratedAsset, nextEditName } from "../../../lib/asset-filing";
import YouTubeOverlayPlayer from "../../../components/YouTubeOverlayPlayer";
import { youtubePlacement, youtubePosition, safeYoutubePlacement, safeYoutubeSticker, safeYoutubeClipCard, defaultYoutubeClipCard, YOUTUBE_CLIP_CARD_ID, clipCardCycleCommand, clipCardStepCommand } from "../../../lib/youtube";
import type { YouTubeState } from "../../../lib/youtube";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChangeEvent, FormEvent, cloneElement, useEffect, useMemo, useRef, useState } from "react";
import { AssetComposition, createProject, deleteProjectFromServer, Project, ProjectAsset, ProjectAssetGeneration, saveProjectToServer, loadProjectFromServer, titleFromProjectTools, GameTool, GameToolType, YIPPEE_KI_YAY_PROJECT_ID } from "../../../lib/project";
import { realProjectTools, libraryItemCount } from "../../../lib/tool-content";

type GenerateOptions = { sourceKey?: string | null; voice?: string | null; voiceTool?: string | null; referenceText?: string | null; baseProject?: Project; durationSeconds?: number; lyrics?: string; instrumental?: boolean; aspectRatio?: string; stability?: number; pendingVideo?: NonNullable<Project["pendingVideos"]>[number]; forCaseItem?: boolean; referenceUrl?: string | null; backdropEligible?: boolean };
import { deleteStoredAsset, hydrateAsset, hydrateProjectAssets, storeGeneratedAsset, storeUploadedAsset } from "../../../lib/asset-store";
import { assetKey, deleteLibraryAsset, resolveAssetIndex } from "../../../lib/asset-deletion";
import { reattachDeckOrphans } from "../../../lib/deck-orphans";
import { landscapeAnimationReference } from "../../../lib/overlay-media";
import { waitForGeneratedVideo } from "../../../lib/video-generation";
import { useManualHistory } from "../../../lib/manual-history";
import { pollImageGeneration } from "../../../lib/poll-image-generation";
import MediaEditor from "../../../components/MediaEditor";
import AssetComposer from "../../../components/AssetComposer";
import CompositionPlayer, { defaultOverlayResult } from "../../../components/CompositionPlayer";
import { applyBuildChanges } from "../../../lib/build-edits";
import { ccssMediaAttachPatch } from "../../../lib/city-crime-scene";
import { characterAttachPatch } from "../../../lib/characters";
import {addCreationControl,clarifyYoutubeSearch} from "../../../lib/build-controls";
import {toolDefaults,infoTypes,cleanPlinkoSlots,cleanWheelSegments,cleanHigherLowerCards,cleanCliffhangerItems,cleanLabelText,convertPrizeWheelTools} from "../../../lib/game-tools";
import {clampBankPressValue,clampBankRoundSeconds} from "../../../lib/bank";
import {cleanSoundPads} from "../../../lib/sound-board";
import {clampDjCrossfadeSeconds,cleanDeckKeyList} from "../../../lib/dj-deck";
import {PLINKO_BOARD_ART_FIELD,plinkoArtStyleOf,plinkoArtTargets,plinkoBoardArtPrompt} from "../../../lib/plinko-art";
import {CHANCE_ART_KEY_FIELD,CHANCE_ART_FALLBACK_DESIGN,chanceArtStyleOf,chanceArtTargets,chanceArtPrompt,isChanceArtType,WHEEL_FACE_ART_KEY_FIELD,WHEEL_FACE_ART_MISSING_FIELD,wheelFaceArtPrompt,wheelFaceArtTargets} from "../../../lib/chance-art";
import {PROJECT_KINDS, isKindGatedFor} from "../../../lib/project-kinds";
import {TALK_TOOL_TYPES} from "../../../lib/talkshow-path";
import {GameInfoHostPanel} from "../../../components/GameInfoTools";
import {BankHostPanel} from "../../../components/BankHostPanel";
import {DjDeckHostPanel} from "../../../components/DjDeckHostPanel";
import {SoundBoardHostPanel} from "../../../components/SoundBoardHostPanel";
import {DjDeckEngine} from "../../../components/DjDeckPlayer";
import {SoundBoardEngine} from "../../../components/SoundBoardPlayer";
import {buildReadiness, publishReviewSummary, type BuildIssue} from "../../../lib/build-readiness";
import {evaluateWorkflow, newlyCompletedSteps, resolveNavigateTarget, workflowStepKey, type JewelNavigate} from "../../../lib/workflow-progress";
import "./workflow.css";
import CardListEditor from "../../../components/CardListEditor";
import PickerHostPanel from "../../../components/PickerHostPanel";
import AssetPoolManager from "../../../components/AssetPoolManager";
import AssetPoolAssignment from "../../../components/AssetPoolAssignment";
import AssetDetailsDialog from "../../../components/AssetDetailsDialog";
import AssetThumbnail from "../../../components/AssetThumbnail";
import { createAssetPool } from "../../../lib/asset-pools";
import { removeGameTool } from "../../../lib/tool-removal";
import { describeZipContents, describeZipSkipped, isZipFileName, planZipImport, playlistPoolName, type ZipMediaKind } from "../../../lib/zip-playlist";
import { isTriviaTextFileName, parseTriviaText, triviaListBaseName, type TriviaUploadResult } from "../../../lib/trivia-upload";
import { cleanTriviaQuestions } from "../../../lib/quiz";
import { unzipSync } from "fflate";
import { removeLegacyCardTimers } from "../../../lib/control-connections";
import { healProjectDocument } from "../../../lib/sequence-repair";
import {createCardList,savedListEntries} from "../../../lib/card-lists";
import GameToolEditor, { overlayToolPlacement } from "../../../components/GameToolEditor";
import { useCityCrimeSceneBuilder } from "../../../components/CityCrimeSceneBuilder";
import RuntimeActionLayers, { useRuntimeActions } from "../../../components/RuntimeActionLayers";
import StandingTools from "../../../components/StandingToolFace";
import WorkshopAiPanel from "../../../components/WorkshopAiPanel";
import { jewelComposerEnter } from "../../../lib/chat-keys";
import GameshowStage from "../../../components/GameshowStage";
import TalkshowStage from "../../../components/TalkshowStage";
import GameNightStage from "../../../components/GameNightStage";
import GameNightSetStage from "../../../components/GameNightSetStage";
import GameNightPublish from "../../../components/GameNightPublish";
import RadioStage from "../../../components/RadioStage";
import BackdropTextLayer from "../../../components/BackdropText";
import { assetBackdropText, assetPromptText } from "../../../lib/backdrop-text";
import { overlayBackgroundHidden } from "../../../lib/overlay-background";
import ConfirmDialog from "../../../components/ConfirmDialog";
import WorkshopAssetsPanel from "../../../components/WorkshopAssetsPanel";
import { GENERATORS, BOARD_LIBRARY, TOOL_LIBRARY, isImage, isVideo, isAudio, type GeneratorType, type LibraryItem } from "../../../lib/workshop-libraries";
import { trimAudioToWav } from "../../../lib/audio-trim";
import { detailedChangeLines } from "../../../lib/jewel-change-summary";








function assetEditStyle(asset: ProjectAsset) {
  const e=asset.edits||{};
  return { transform:`translate(${e.offsetX||0}px,${e.offsetY||0}px) scale(${e.zoom||1}) rotate(${e.rotation||0}deg) scaleX(${e.flipX?-1:1}) scaleY(${e.flipY?-1:1})`, opacity:e.opacity??1, filter:`brightness(${e.brightness??100}%) contrast(${e.contrast??100}%) saturate(${e.saturation??100}%) blur(${e.blur??0}px)` };
}


export default function ProjectWorkspace() {
  const params = useParams<{ id: string }>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [buildAiOpen,setBuildAiOpen]=useState(false);
  // Wheel draw note (Jessica, 2026-12-20): when the wheel lands the
  // runtime draws from that category's pool behind the scenes and
  // hands the status-box line here ("Wheel → Movie Clip → Title"
  // for a clip category, "Wheel → Trivia" otherwise). The line is
  // held in this ref until trigger() writes it to the event log —
  // the callback fires inside runtime.fire, before trigger writes
  // its own "→ action triggered" line, so trigger must write the
  // wheel line instead of overwriting it.
  const wheelDrawNote = useRef<string | null>(null);
  // The last wheel-draw line, held in the status box until the next
  // spin (Jessica, 2026-12-20): the box shows the result of each
  // wheel spin — the category, and for a clip category the drawn
  // title — and a later button press must not erase it, or the host
  // loses the title they need to search YouTube. Before any spin
  // the box shows the latest press line, as before.
  const [lastWheelDraw, setLastWheelDraw] = useState<string | null>(null);
  const runtime = useRuntimeActions(project,states=>{if(project)persist({...project,cardPreviewStates:states});},(control)=>{
    // Timer value (Jessica, 2026-12-18): the host picks 5/10/15/
    // 20/30 on the dashboard when the question card appears, and
    // the value chosen sets the ONE timer. The runtime already
    // applied it to the running countdown; save it here so it
    // survives a reload and the next publish as the timer's
    // duration. Returns before the YouTube fallthrough below —
    // a timer choice must never open private YouTube search.
    if(control.action.startsWith("timer.set.")){
      const parsed = timerAction(control.action);
      const current = projectRef.current;
      if(parsed && parsed.operation === "set" && parsed.seconds != null && current){
        persist({...current,gameTools:current.gameTools.map(t=>t.id===parsed.toolId&&t.type==="countdown"?{...t,config:{...t.config,seconds:parsed.seconds}}:t)});
      }
      return;
    }
    // The Clip Card's step actions (Jessica, 2026-12-20): a fired step
    // is a YouTube command for the staged card — display it paused,
    // play it, or hide it. The callback translates the step's own
    // action, so a step never needs the live state to run.
    if (control.action.startsWith("youtube.clip.")) {
      const command = clipCardStepCommand(control.action);
      if (command) void previewYoutube(command);
      return;
    }
    // Next Puzzle (Jessica, 2026-12-13): the board advances to the
    // next puzzle from its pool — a new category and a new phrase —
    // and the word card resets to blanks for that puzzle.
    if(control.action.startsWith("board.next.")){
      const boardId=control.action.slice("board.next.".length);
      const current=projectRef.current;
      if(!current)return;
      const board=current.gameTools.find(t=>t.id===boardId&&t.type==="blank-board");
      if(!board)return;
      const next=nextBoardPuzzle(board);
      if(!next)return;
      const blanks=next.sampleWord.split(" ").map(w=>w.split("").map(() => "_").join(" ")).join("   ");
      const revealCardId=boardId.replace(/-board$/, "-word");
      const nextTools=current.gameTools.map(t=>{
        if(t.id===boardId)return{...t,config:{...t.config,sampleWord:next.sampleWord,word:next.word,category:next.category,title:next.title,areas:next.areas,poolIndex:next.poolIndex}};
        if(t.id===revealCardId)return{...t,config:{...t.config,text:blanks,sampleText:blanks}};
        return t;
      });
      persist({...current,gameTools:nextTools});
      return;
    }
    setYoutubeToolOpen(true);setSideBySideTesting(true);
  },undefined,(line)=>{wheelDrawNote.current=line;});
  const projectRef = useRef<Project | null>(null);
  projectRef.current = project;
  const [draft, setDraft] = useState("");
  const [workflowStep, setWorkflowStep] = useState(0);
  const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false);
  const [workshopStep, setWorkshopStep] = useState(0);
  const [gameshowStep, setGameshowStep] = useState("plan");
  // Where Jewel last directed the creator inside Imagine and Create
  // (her validated navigate directive): the light stages show the
  // area she named — the media shelf, say, when she takes them to
  // the media she made for them — until she directs them elsewhere.
  // Scoped to the project it was given in, so it never leaks across.
  const [jewelStageArea, setJewelStageArea] = useState<{ projectId: string; stepId: string } | null>(null);
  const gameshowStepInit = useRef<string | null>(null);
  useEffect(() => {
    if (!project || project.kind !== "gameshow" || gameshowStepInit.current === project.id) return;
    gameshowStepInit.current = project.id;
    const current = evaluateWorkflow(project).current;
    if (current && current.stageIndex === 0) setGameshowStep(current.stepId);
  }, [project]);
  const [viewerCcssEntitled, setViewerCcssEntitled] = useState(false);
  const [ownerCcssEntitled, setOwnerCcssEntitled] = useState(false);
  // The signed-in viewer's own email, from the same /api/me read as the
  // CCS viewer check below. The kind dropdown's Coming Soon gate keys on
  // it: radio's entitlement is two named accounts (Jessica, 2026-11-25),
  // not the admin role. Null until known — the gate resolves closed.
  const [viewerEmail, setViewerEmail] = useState<string | null>(null);
  // Creator identification is admin-only: the project endpoint sends
  // creatorEmail solely to admins (null for everyone else), and the topbar
  // label renders only when this viewer is an admin.
  const [creatorEmail, setCreatorEmail] = useState<string | null>(null);
  const [viewerIsAdmin, setViewerIsAdmin] = useState(false);
  // City Crime Scene is scoped to the PROJECT OWNER: it is offered only when
  // the signed-in viewer is entitled AND this project belongs to an entitled
  // account. Both facts default to false until known, so an entitled account
  // opening someone else's project never sees it there — not even briefly.
  const ccssEntitled = viewerCcssEntitled && ownerCcssEntitled;

  // Check City Crime Scene entitlement (the signed-in viewer)
  useEffect(() => {
    fetch("/api/me", {cache:"no-store"}).then(r=>r.json()).then(d=>{
      const email = (d.email||"").toLowerCase();
      setViewerCcssEntitled(canUseCityCrimeScene(email));
      setViewerEmail(d.email ? String(d.email) : null);
    }).catch(()=>{});
  }, []);

  // Check City Crime Scene entitlement (this project's owner, computed
  // server-side by the project endpoint; only the boolean is ever used for
  // entitlement). The same response carries the admin-only creatorEmail and
  // viewerIsAdmin flag for the topbar's creator label.
  useEffect(() => {
    setOwnerCcssEntitled(false);
    setCreatorEmail(null);
    setViewerIsAdmin(false);
    fetch(`/api/projects/${encodeURIComponent(params.id)}`, {cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
      setOwnerCcssEntitled(d?.ownerCcssEntitled===true);
      setCreatorEmail(typeof d?.creatorEmail === "string" ? d.creatorEmail : null);
      setViewerIsAdmin(d?.viewerIsAdmin===true);
    }).catch(()=>{});
  }, [params.id]);
  const [entryStages, setEntryStages] = useState<EntryStages>({});
  const entryStagesRef = useRef<EntryStages>({});
  const [buildEntryRequest, setBuildEntryRequest] = useState<BuildEntryRequest | null>(null);
  const buildEntryCounter = useRef(0);
  useEffect(() => {
    const stored = readEntryStages(params.id);
    entryStagesRef.current = stored;
    setEntryStages(stored);
  }, [params.id]);
  function markEntryStage(stage: number, started: boolean) {
    const next = { ...entryStagesRef.current, [stage]: started };
    entryStagesRef.current = next;
    setEntryStages(next);
    rememberEntryStages(params.id, next);
  }
  function openRenameTitle() {
    // The plan form is retired (Jessica, 2026-12-12): the title is renamed
    // in the top bar, and everything else about the plan goes through Jewel.
    setProjectTitleDraft(project?.name || "");
    setRenamingProject(true);
  }
  function requestBuildEntry(task: BuildEntryRequest["task"], highlight = false) {
    setAiControlFocus(null);
    setBuildEntryRequest({ task, request: ++buildEntryCounter.current, highlight });
    if (workflowStep !== 1) chooseWorkflowStep(1);
  }
  function requestBuildFix(kind: "tool" | "control", id: string) {
    setAiControlFocus(null);
    setBuildEntryRequest({ task: "fix", request: ++buildEntryCounter.current, fixTarget: { kind, id }, highlight: true });
    if (workflowStep !== 1) chooseWorkflowStep(1);
  }
  function fixChecklistIssue(issue: BuildIssue) {
    if (issue.kind === "asset") { selectAsset(issue.targetId); openSavedWorkshop(1); return; }
    // A tool whose CONTENT is unfinished (choose its question pool, add
    // its entries, pick its card list) is customized in Imagine and
    // Create, where its settings and the library live — the checklist
    // sends the creator there, to that tool's own folder (Jessica,
    // 2026-11-29: the row said "Fix in Set the Stage" for work Set the
    // Stage cannot do). Wiring problems (connect a button, add to the
    // overlay) and control problems stay with Set the Stage, whose
    // Build Space holds the dashboard those fixes act on.
    if (issue.kind === "tool" && issue.fix === "customize") { openWorkshopToolForFix(issue.targetId); return; }
    requestBuildFix(issue.kind, issue.targetId);
  }
  // Land on one tool's customize folder in Imagine and Create: open the
  // Assets & tools section, unfold the tools folder and the tool's own
  // folder, and flash the shared fix highlight on it.
  function openWorkshopToolForFix(toolId: string) {
    if (workflowStep !== 0 || workshopStep !== 1) chooseWorkflowStep(0, 1);
    requestAnimationFrame(() => {
      const area = document.getElementById("workshop-tools");
      const outer = area?.querySelector<HTMLButtonElement>('[data-folder-title] > button');
      if (outer?.getAttribute("aria-expanded") === "false") outer.click();
      requestAnimationFrame(() => {
        const folder = document.getElementById(`workshop-tool-${toolId}`);
        if (!folder) { area?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
        const toggle = folder.querySelector<HTMLButtonElement>('[data-folder-title] > button');
        if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
        requestAnimationFrame(() => {
          folder.scrollIntoView({ behavior: "smooth", block: "center" });
          folder.classList.add("fix-highlight");
          window.setTimeout(() => folder.classList.remove("fix-highlight"), 1900);
        });
      });
    });
  }
  // The publish checklist's no-background row: a background is made or
  // chosen in Imagine and Create — background-first with Jewel, from
  // the library that lives there. Set the Stage can FIND anything in
  // the Library drawer (library unification, 2026-12-12), but it
  // carries no upload door and no generation. (Set the Stage's own
  // background PLACEMENT step keeps
  // its separate entry, requestBuildEntry("background"), untouched.)
  function fixMissingBackground() {
    openJewelForGeneration();
  }
  function finishBuildEntry(request: number) {
    setBuildEntryRequest(current => current?.request === request ? null : current);
  }
  function openSavedWorkshop(section: 1 | 2) {
    if (workflowStep !== 0 || workshopStep !== section) chooseWorkflowStep(0, section);
    requestAnimationFrame(() => {
      const id = section === 2 ? "workshop-scenes" : projectRef.current?.assets.some(asset => asset.url || asset.storageKey) ? "workshop-assets" : "workshop-tools";
      const area = document.getElementById(id);
      const folder = id === "workshop-assets" ? null : area?.querySelector<HTMLButtonElement>('[data-folder-title] > button');
      if (folder?.getAttribute("aria-expanded") === "false") folder.click();
      area?.scrollIntoView({ behavior: "smooth", block: "center" });
      (folder || area?.querySelector<HTMLInputElement>('input[type="search"]'))?.focus({ preventScroll: true });
    });
  }
  // The Library drawer (library unification, 2026-12-12): the
  // project's full library over any area, without losing the creator's
  // place. Finding only — it stages nothing by itself. In Set the
  // Stage an image/video can be placed from the drawer; everywhere
  // else a tile takes the creator to the asset in the workshop library.
  const libraryDrawerElement = libraryDrawerOpen && project ? (
    <ProjectLibraryDrawer project={project} area={workflowStep as 0 | 1 | 2}
      onClose={() => setLibraryDrawerOpen(false)}
      // Opening an asset (Jessica, 2026-12-17): the drawer shows the
      // asset details box itself, in any area — it no longer hands the
      // asset to the workshop library, whose details panel does not
      // render on the step View used to navigate to (so View closed the
      // drawer and opened nothing).
      onEditAsset={index => { setLibraryDrawerOpen(false); setEditingAssetIndex(index); }}
      onMakeVariation={makeVariation}
      onRenameAsset={renameProjectAsset}
      onDeleteAsset={handleDeleteAsset}
      onPoolsChange={saveAssetPools}
      onPersist={persist}
      onPlaceAsset={(asset, role) => {
        const index = (projectRef.current || project).assets.findIndex(item => (item.storageKey || item.name) === (asset.storageKey || asset.name));
        setLibraryDrawerOpen(false);
        if (index >= 0) placeSceneImage(index, role);
      }}
      // The question-card frame (Jessica, 2026-12-17): set an image as
      // the background of every question card, full-overlay. The drawer
      // stays open so the creator sees the confirmation notice; the
      // frame itself only shows when a card is drawn, never on its own.
      onUseAsCardBackground={(asset) => {
        const latest = projectRef.current || project;
        const key = asset.storageKey || asset.name;
        const { project: next, count } = withQuestionCardFrame(latest, key);
        if (count > 0) persist(next);
        return count;
      }}
      onOpenWorkshopSection={section => { setLibraryDrawerOpen(false); openSavedWorkshop(section); }}
      onGoToStage={() => { setLibraryDrawerOpen(false); chooseWorkflowStep(1); }}
    />
  ) : null;
  // Workflow spine (lib/workflow-progress.ts): record one of the few facts
  // that cannot be derived from project data, through the normal save path.
  function recordWorkflowFact(patch: { toolboxOpened?: boolean; rehearsed?: boolean; researched?: boolean }) {
    const latest = projectRef.current;
    if (!latest) return;
    const current = latest.workflowProgress || {};
    if (Object.entries(patch).every(([key, value]) => (current as Record<string, unknown>)[key] === value)) return;
    persist({ ...latest, workflowProgress: { ...current, ...patch } });
  }
  // Talk Show (Jessica, 2026-11-04): when the creator declines one of
  // Jewel's optional topics in conversation, her validated navigate
  // directive carries the skipStepId and this records the skip on the
  // project — the workflow model counts it as complete, and the topic
  // stays open to change afterwards.
  function skipTalkArea(stepId: string) {
    const latest = projectRef.current;
    if (!latest) return;
    const current = latest.workflowProgress || {};
    if ((current.skipped || []).includes(stepId)) return;
    persist({ ...latest, workflowProgress: { ...current, skipped: [...(current.skipped || []), stepId] } });
  }
  // Land on the exact screen a workflow step names. Used by Jewel's
  // validated navigate directives and by her panel's progress strip alike,
  // so both always take the creator to the same place.
  function goToWorkflowStep(stage: number, stepId?: string) {
    // The Library is not a workflow step: Jewel's validated navigate
    // to "library" opens the drawer over wherever the creator is.
    if (stepId === "library") { setLibraryDrawerOpen(true); return; }
    if (stage === 1) {
      if (stepId === "background") { requestBuildEntry("background"); return; }
      if (stepId === "placed" || stepId === "buttons") { requestBuildEntry("add"); return; }
      if (stepId === "rehearsed") { requestBuildEntry("test"); return; }
      if (stepId === "readiness") { requestBuildEntry("review"); return; }
      chooseWorkflowStep(1); return;
    }
    if (stage === 2) { chooseWorkflowStep(2); return; }
    if (projectRef.current?.kind === "talk" && stepId) {
      if (stepId === "missed") recordWorkflowFact({ toolboxOpened: true });
      chooseWorkflowStep(0);
      return;
    }
    if (stepId) setGameshowStep(stepId);
    if (stepId === "plan") { openRenameTitle(); return; }
    if (stepId === "media") { openJewelForGeneration(); return; }
    if (stepId === "trivia-cards") { openJewelForGeneration(); return; }
    if (stepId === "board") { openWorkshopTool("boards"); return; }
    if (stepId === "tools") { openWorkshopTool("tools"); return; }
    if (stepId === "scenes") { openSavedWorkshop(2); return; }
    if (stepId === "toolbox") { recordWorkflowFact({ toolboxOpened: true }); openSavedWorkshop(1); return; }
    chooseWorkflowStep(0);
  }
  function honorJewelNavigate(navigate: JewelNavigate) {
    const latest = projectRef.current;
    if (!latest) return;
    // The light stages (talk + gameshow Imagine and Create) show the
    // ONE area Jewel is on, which the workflow model otherwise picks
    // — so when she directs the creator to an Imagine and Create
    // step, that step is what the stage surfaces. This is how she
    // takes them to their generated media instead of describing a
    // place: the shelf she named is the shelf on the page.
    if (navigate.stepId === "library") { setLibraryDrawerOpen(true); return; }
    // LOCK (Jessica, 2026-12-13 — Word Smith: Jewel built the
    // background and the page moved the user to staging, first thing):
    // a Jewel directive NEVER moves the creator out of Imagine and
    // Create — not to Set the Stage, not to Showtime!. Generating a
    // piece never switches areas: what she builds lands in the Library
    // and the creator stays put until they say they are finished with
    // media, and staging is the creator's own click on the stage tabs.
    // The server strips stage 1/2 directives in validateNavigate; this
    // guard holds the line if one ever reaches the page another way.
    // A skip riding along is still recorded, so the topic counts as
    // complete even though the move is refused.
    if (navigate.stage !== 0) {
      if (navigate.skipStepId) skipTalkArea(navigate.skipStepId);
      return;
    }
    if (navigate.stepId) setJewelStageArea({ projectId: latest.id, stepId: navigate.stepId });
    // A skip Jewel recorded in conversation (validated server-side
    // against the model's skippable steps) lands on the project first,
    // so the topic she directs to is already the current one.
    if (navigate.skipStepId) skipTalkArea(navigate.skipStepId);
    if (navigate.targetId) {
      const target = resolveNavigateTarget(latest, navigate.targetId);
      // LOCK (Jessica, 2026-12-13): a Jewel target never moves the
      // creator to Set the Stage either — a tool is shown in its
      // Imagine and Create folder, a dashboard control stays where it
      // is until the creator taps Set the Stage themselves, and an
      // asset opens in the workshop library. requestBuildFix and
      // requestBuildEntry belong to the creator's own clicks (the
      // publish checklist, the Library drawer), never to her
      // directives.
      if (target?.kind === "tool") { openWorkshopToolForFix(target.id); return; }
      if (target?.kind === "control") { return; }
      if (target?.kind === "asset") { selectAsset(target.id); openSavedWorkshop(1); return; }
    }
    goToWorkflowStep(navigate.stage, navigate.stepId);
  }
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [backgroundIntent, setBackgroundIntent] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const workflowRef = useRef<HTMLElement>(null);
  function chooseWorkflowStep(step: number, substep = workshopStep) {
    setWorkflowStep(step);
    setWorkshopStep(substep);
    if (step === 1) setPreviewMode("overlay");
    // Prefer the ref: it is the freshest project even mid-Jewel-task, when
    // this closure's state still holds the pre-task project and persisting
    // it would revert the task's edits (Jewel's navigate directives land
    // here at the end of her turn).
    const current = projectRef.current || project;
    if (current) persist({ ...current, workflow: { stage: step, workshopStep: substep, promptDraft: draft }, updatedAt: "just now" });
  }
  function focusJewelPrompt() {
    requestAnimationFrame(() => {
      promptRef.current?.scrollIntoView({ block: "center" });
      promptRef.current?.focus({ preventScroll: true });
    });
  }
  // One way to reach Jewel from anywhere in the project. Workshop: the chat panel is
  // already on screen. Build Space: unhide it first. Publish: the panel is not usable
  // there, so move to Build Space (where it lives) and open it after the switch renders.
  function openJewel() {
    if (workflowStep === 2) chooseWorkflowStep(1);
    if (workflowStep !== 0) setBuildAiOpen(true);
    focusJewelPrompt();
  }
  // The wand scene in the Talk Show background area IS the doorway
  // into Jewel (Jessica, 2026-11-04): stepping in through the picture
  // reveals her conversation if the creator had hidden it, brings the
  // panel into view, and lands on her input — whether the panel was
  // open or collapsed.
  function enterJewelFromScene() {
    requestJewelOpen();
    focusJewelPrompt();
  }
  // Generation has no form anymore: the media and trivia steps land on
  // Jewel herself — she is where generation happens now (Piece 2, Half B).
  function openJewelForGeneration() {
    chooseWorkflowStep(0, 1);
    focusJewelPrompt();
  }
  // Demonstrations route every ask to Jewel: an example phrase fills her
  // real input and focuses it — nothing is sent until the creator sends it.
  function askJewel(text: string) {
    setDraft(text);
    focusJewelPrompt();
  }
  // The guided path's own navigation: switching steps only changes which
  // demonstration screen shows (plus the toolbox fact, since viewing the
  // Review screen IS opening the toolbox). Stage changes still go through
  // goToWorkflowStep, and Jewel's directives use it directly as before.
  function selectGameshowStep(stage: number, stepId?: string) {
    if (stage === 0 && stepId) {
      if (stepId === "toolbox") recordWorkflowFact({ toolboxOpened: true });
      setGameshowStep(stepId);
      return;
    }
    goToWorkflowStep(stage, stepId);
  }
  function openWorkshopTool(tool: "boards" | "tools") {
    chooseWorkflowStep(0, 1);
    setShowBoardTemplates(tool === "boards");
    setShowToolTemplates(tool === "tools");
    requestAnimationFrame(() => {
      const target = document.getElementById({ boards: "board-templates", tools: "tool-templates" }[tool]);
      if (!target) return;
      // The form opens in the Jewel column, across from the Creation tools
      // click: bring the whole form panel along, flash it with the shared
      // fix highlight, and land with its Generate button in view too, so
      // the click and its form read as one chain (usability items 2 and 4).
      const panel = target.closest<HTMLElement>(".idea-card") || target;
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
      panel.classList.add("fix-highlight");
      window.setTimeout(() => panel.classList.remove("fix-highlight"), 1900);
      (target.matches("input,textarea") ? target : target.querySelector<HTMLElement>("button,input,textarea"))?.focus({ preventScroll: true });
      const commit = panel.querySelector<HTMLElement>("button.build-btn");
      if (commit) window.setTimeout(() => commit.scrollIntoView({ behavior: "smooth", block: "nearest" }), 450);
    });
  }
  async function saveProgress() {
    if (!project || saveBusy) return;
    setSaveBusy(true); setSaveStatus("Saving your progress…");
    try {
      await saveQueue.current;
      // Save from the page's one source of truth — the copy persist()
      // keeps current in projectRef — read AFTER the queue drains, never
      // from the render snapshot in `project`. The snapshot can lag a
      // Jewel-applied change that landed after the last render; saving
      // it would clobber that newer state on the server and then revert
      // the page to the stale copy. The write itself goes through the
      // same guarded queue as every other save (enqueueSave), with the
      // ref updated first so anything saved concurrently derives from
      // this copy rather than racing it.
      const latest = projectRef.current || project;
      const next = { ...latest, name: titleFromProjectTools(latest), workflow: { stage: workflowStep, workshopStep, promptDraft: draft }, updatedAt: "just now" };
      projectRef.current = next;
      setProject(next);
      await enqueueSave(next);
      setSaveStatus("All changes saved.");
    } catch(error) { setSaveStatus(error instanceof Error ? error.message : "Could not save. Please try again."); }
    finally { setSaveBusy(false); }
  }
  const [renamingProject, setRenamingProject] = useState(false);
  const [projectTitleDraft, setProjectTitleDraft] = useState("");
  const [building, setBuilding] = useState(false);
  const [jewelProgress, setJewelProgress] = useState("");
  const taskRunning = useRef(false);
  const taskProgress = useRef<((text: string) => void) | null>(null);
  const workspaceMounted = useRef(true);
  const taskSaveError = useRef("");
  const [mediaPlayback, setMediaPlayback] = useState<{start: () => void} | null>(null);
  const activeProjectId = useRef(params.id);
  activeProjectId.current = params.id;

  const [aiUndo,setAiUndo]=useState<Project|null>(null);
  const [aiControlFocus,setAiControlFocus]=useState<{id:string;request:number}|null>(null);
  const [buildSelection,setBuildSelection]=useState<{kind:string;id:string}|null>(null);
  const [chatDrawer, setChatDrawer] = useState(false);
  const [youtubeToolOpen,setYoutubeToolOpen] = useState(false);
  const [positionAssetKey,setPositionAssetKey]=useState<string|null>(null);
  const [selectedAssetKey,setSelectedAssetKey]=useState<string|null>(null);
  // Which copy of the selected file is open: assets are named by
  // storageKey || name, so two copies of one file share a key. The
  // occurrence (0 = first copy, 1 = the duplicate) travels with the
  // key everywhere selection is set, or a delete aimed at the second
  // copy lands on the first — the one the question-card frame uses.
  const [selectedAssetOccurrence,setSelectedAssetOccurrence]=useState(0);
  /** Select one exact copy of an asset (or clear the selection). */
  function selectAsset(key: string | null, occurrence = 0) { setSelectedAssetKey(key); setSelectedAssetOccurrence(occurrence); }
  const [assetSearch,setAssetSearch]=useState("");
  const [assetKindFilter,setAssetKindFilter]=useState<"all"|"image"|"video"|"audio"|"other">("all");
  const [youtubePreview, setYoutubePreview] = useState<YouTubeState | null>(null);
  const [youtubeFeedback, setYoutubeFeedback] = useState<{playbackId:string;status:string;errorCode?:number}|null>(null);
  const youtubeActualPosition = useRef<number | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [hostKey, setHostKey] = useState("");
  const [dashboardLinkStatus, setDashboardLinkStatus] = useState("");
  const [publishNotice, setPublishNotice] = useState("");
  const [publishOutcome, setPublishOutcome] = useState("");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [triviaListBusy, setTriviaListBusy] = useState(false);
  const [newCardEditorId,setNewCardEditorId]=useState("");
  const [cardDraft,setCardDraft]=useState<{tool:GameTool;controls:Project["controls"]}|null>(null);
  const newCardDialog=useRef<HTMLDialogElement>(null);
  const [listEditorId,setListEditorId]=useState("");
  const [listDraft,setListDraft]=useState<GameTool|null>(null);
  const listDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(listEditorId&&listDialog.current&&!listDialog.current.open){listDialog.current.showModal();listDialog.current.querySelector<HTMLInputElement>('input')?.focus();}},[listEditorId]);
  function openNewList(){const current=projectRef.current;if(!current)return;const list=createCardList();setListDraft(list);setListEditorId(list.id);}

  useEffect(()=>{if(newCardEditorId&&newCardDialog.current&&!newCardDialog.current.open){newCardDialog.current.showModal();newCardDialog.current.querySelector<HTMLInputElement>('input')?.focus();}},[newCardEditorId]);
  function createWorkshopCard(kind:'question'|'blank'){
    const current=projectRef.current||project;if(!current)return;
    // One Question Cards tool per project (owner ruling, 2026-11-12): when
    // the project already has one, open the card editor on the EXISTING
    // tool instead of minting a duplicate with its own dashboard button.
    // Blank cards are exempt — a project may hold several of those.
    if(kind==='question'){const existing=current.gameTools.find(t=>t.type==='question-card');if(existing){setCardDraft({tool:existing,controls:[]});setNewCardEditorId(existing.id);setAssetStatus('You already have Question Cards — here’s the editor. A project only needs one set.');return;}}
    try{const next=createCardSystem(current,undefined,kind);const card=next.gameTools[next.gameTools.length-1];setCardDraft({tool:card,controls:next.controls.filter(c=>!current.controls.some(x=>x.id===c.id))});setNewCardEditorId(card.id);setAssetStatus(kind==='blank'?'New blank card — customize it in the editor, then save to create it.':'New question and answer cards — choose their question pool and customize their appearance, then save to create them.');}
    catch(error){setAssetStatus(error instanceof Error?error.message:'Card creation failed. Please try again.');}
  }
  const [showBoardTemplates, setShowBoardTemplates] = useState(false);
  const [showBoardGuide, setShowBoardGuide] = useState(false);
  const [guideBoardId, setGuideBoardId] = useState("");
  const [showToolTemplates, setShowToolTemplates] = useState(false);
  // Kept for Jewel's request context: her turns read this as the selected
  // reference image fallback (see runAssistantTask's selectedImageKey). The
  // generator form that used to set it is gone (Piece 2, Half B); nothing
  // writes it now, so it stays empty unless a future surface sets it.
  const [videoReferenceKey] = useState("");
  const [generationQueue, setGenerationQueue] = useState<{ type: GeneratorType; prompt: string; options?: GenerateOptions; projectId: string }[]>([]);
  const generationBusyRef = useRef(false);
  const [assetBusy, setAssetBusy] = useState(false);
  const [assetStatus, setAssetStatus] = useState("");
  // The playlist a just-finished zip upload created (owner standard,
  // 2026-11-09: a zip must ACT as a playable playlist). The panel
  // presents its player with the upload's completion status, so the
  // creator can press Play immediately instead of hunting through
  // the asset pools for it. Local presentation state only — the pool
  // and its tracks are already saved into the project by handleFiles.
  const [addedPlaylist, setAddedPlaylist] = useState<{ projectId: string; poolName: string; tracks: ProjectAsset[] } | null>(null);
  // The zip destination prompt (owner spec, 2026-12-03): when a zip
  // is uploaded the creator is asked, before anything is added,
  // whether everything inside lands as ONE pool or as INDIVIDUAL
  // files — nothing silent, nothing assumed. handleFiles awaits the
  // answer through the stored resolver; cancelling adds nothing
  // from that zip. The dialog element rides alongside the shared
  // file input into every render path, so the prompt can always
  // actually appear wherever the upload started.
  const [zipPrompt, setZipPrompt] = useState<{ zipName: string; contents: string; resolve: (choice: "pool" | "individual" | null) => void } | null>(null);
  function askZipDestination(zipName: string, contents: string) {
    return new Promise<"pool" | "individual" | null>(resolve => setZipPrompt({ zipName, contents, resolve }));
  }
  function answerZipPrompt(choice: "pool" | "individual" | null) {
    const prompt = zipPrompt;
    setZipPrompt(null);
    prompt?.resolve(choice);
  }
  useEffect(() => { if (assetStatus) taskProgress.current?.(assetStatus); }, [assetStatus]);
  // Generation queue: when the current generation finishes, start the next
  // queued request for this project automatically.
  useEffect(() => {
    if (assetBusy || generationBusyRef.current || !generationQueue.length) return;
    const [job, ...rest] = generationQueue;
    setGenerationQueue(rest);
    if (!projectRef.current || job.projectId !== projectRef.current.id) return;
    void queueOrGenerate(job.type, job.prompt, job.options);
  }, [assetBusy, generationQueue]);
  const [boardDesignerId,setBoardDesignerId]=useState("");
  const [boardDraft,setBoardDraft]=useState<GameTool|null>(null);
  const [backgroundDestinationKey,setBackgroundDestinationKey]=useState("");
  const [triviaConfig, setTriviaConfig] = useState<any>(null);
  const [activeTrivia, setActiveTrivia] = useState<string | null>(null);
  const [triviaAnswerRevealed, setTriviaAnswerRevealed] = useState(false);
  const [triviaBusy, setTriviaBusy] = useState(false);
  const [triviaTopics, setTriviaTopics] = useState<string[]>([]);
  const [editingAssetIndex, setEditingAssetIndex] = useState<number | null>(null);
  const [showAssetComposer, setShowAssetComposer] = useState(false);
  const [editingComposition, setEditingComposition] = useState<AssetComposition | undefined>();
  const [sideBySideTesting, setSideBySideTesting] = useState(true);
  const [previewMode, setPreviewMode] = useState<"overlay" | "dashboard">("overlay");
  const [selectedControlId, setSelectedControlId] = useState<string | null>(null);
  const [previewAction, setPreviewAction] = useState<{ composition: AssetComposition; control: Project["controls"][number]; at: number } | null>(null);
  const [dragPlacement, setDragPlacement] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
  const placementPointer = useRef<{ id: string; clientX: number; clientY: number; x: number; y: number; width: number; height: number; resize: boolean; stageWidth: number; stageHeight: number } | null>(null);
  const saveQueue = useRef(Promise.resolve());
  const saveRevision=useRef(0);
  const queuedSaveRevisions=useRef(new Map<string,number>());
  // The exact object most recently written to the server for the open
  // project (set inside enqueueSave when a write actually lands). Jewel's
  // check-off surfacing evaluates against the saved document — this, or a
  // fresh re-read of it — never against the in-memory draft alone.
  const lastSavedProject = useRef<Project | null>(null);
  // Check-off surfacing runs one evaluation at a time, in turn order.
  const checkoffChain = useRef(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let found: Project | null = null;
      // Retry loading with backoff (handles race condition when project was just created)
      for (let attempt = 0; attempt < 5; attempt++) {
        try { found = await loadProjectFromServer(params.id); } catch (error) { setAssetStatus(error instanceof Error ? error.message : "Could not load project."); }
        if (found || cancelled) break;
        if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      if (!found) {
        setLoadFailed(true);
        return;
      }
      let hydrated = found;
      try {
        hydrated = await hydrateProjectAssets(found);
      } catch {
        hydrated = found;
      }
      // Heal a wound from before the single-writer save lineage: a
      // stale save could erase a generated asset's entry from the
      // project while the file itself stayed in storage and the talk
      // deck kept referencing it — the slide then shows a placeholder
      // for a picture that was never deleted. Re-attach any deck
      // reference whose file still resolves (lib/deck-orphans) and,
      // only when something was actually re-attached, save the healed
      // project once through the same guarded queue as every other
      // write, so the repair joins the page's one save lineage instead
      // of racing it. An unhealed project is loaded exactly as before.
      let healed = hydrated;
      try {
        healed = (await reattachDeckOrphans(hydrated, hydrateAsset)) || hydrated;
      } catch {
        healed = hydrated;
      }
      if (cancelled) return;
      // The second wheel is gone (Jessica, 2026-11-15: "there is no
      // need for a second big wheel"): a saved Big Prize Wheel becomes
      // the selector Game Wheel on load, losslessly — its values
      // become the wheel's segments, cleaned like any Jewel-written
      // labels, and its name, title, colors, artwork and placement
      // carry over (lib/game-tools convertPrizeWheelTools). Like the
      // deck heal above, a converted project is saved back once
      // through the guarded queue; an untouched project loads exactly
      // as before.
      // A cycle button whose single-action targets were deleted
      // (Jewel deleted them when she built the Trivia, Pick Five and
      // Wheel cycles for Yippee Ki Yay, 2026-12-17) throws on every
      // press and shows nothing. Recreate the missing buttons from
      // the steps' labels and re-point the steps
      // (lib/sequence-repair), here in the conversion step so the
      // save-back below fires exactly when anything changed: a
      // repaired project is saved once through the same guarded
      // queue, an untouched project loads exactly as before, and the
      // repair flows into the next publish.
      const converted = healProjectDocument(convertPrizeWheelTools(healed));
      const loadedProject = removeLegacyCardTimers({ ...clarifyYoutubeSearch(converted), gameTools: (clarifyYoutubeSearch(converted).gameTools || []).map(tool => tool.type !== "trivia-board" && tool.type !== "blank-board" ? { ...tool, inToolbox: true } : tool) });
      setProject(loadedProject);
      if (healed !== hydrated || converted !== healed) void enqueueSave(loadedProject);
      setWorkflowStep(Math.max(0, Math.min(2, found.workflow?.stage ?? 0)));
      setWorkshopStep(Math.max(0, Math.min(2, found.workflow?.workshopStep ?? 0)));
      setDraft(found.workflow?.promptDraft || "");
      const localHostKey = window.localStorage.getItem(`ttc-host-key-${found.id}`) || "";
      setHostKey(localHostKey);
      // A browser that never held this game's key (fresh device,
      // cleared storage) recovers the CURRENT key from the server, so
      // the private dashboard URL shown in this builder is the
      // working link. Recovering never creates or changes the key.
      if (!localHostKey && found.publishedSnapshot) void fetchCurrentHostKey(found.id);
      const tool = (found.gameTools || []).find(t => t.name === "Trivia Board");
      setTriviaConfig(tool?.config || null);
      setTriviaTopics(Array.isArray(tool?.config?.categories) ? tool.config.categories.map((c:any)=>String(c.name)) : []);
    })();
    return () => { cancelled = true; };
  }, [params.id]);
  const projectUrl = useMemo(() => project ? (process.env.NEXT_PUBLIC_PROJECT_BASE_DOMAIN ? `https://${project.slug}.${process.env.NEXT_PUBLIC_PROJECT_BASE_DOMAIN}` : `/published/${project.slug}`) : "", [project]);
  const privateDashboardUrl = projectUrl && hostKey ? `${projectUrl}?key=${encodeURIComponent(hostKey)}` : projectUrl;
  const HOST_KEY_PATTERN = /^[a-f0-9]{64}$/;
  async function fetchCurrentHostKey(forProjectId?: string): Promise<string | null> {
    // Recover the CURRENT dashboard key from the server (GET
    // /api/projects/[id]/host-key). The server stores the key
    // encrypted so the owner can always be shown the current working
    // private dashboard link, whatever browser they are on. This
    // NEVER creates or changes the key — a browser that lost its
    // local copy gets the existing link back instead of silently
    // minting a new one and killing every link already handed out.
    const targetId = forProjectId || project?.id;
    if (!targetId) return null;
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(targetId)}/host-key`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !HOST_KEY_PATTERN.test(data.hostKey || "")) return null;
      window.localStorage.setItem(`ttc-host-key-${targetId}`, data.hostKey);
      setHostKey(data.hostKey);
      return data.hostKey;
    } catch { return null; }
  }
  async function resetHostKey(): Promise<string> {
    // The ONLY way a dashboard key changes: the explicit owner reset
    // (POST /api/projects/[id]/host-key with { reset: true }), sent
    // solely by the labeled Reset dashboard link action after the
    // owner confirms old links will stop working. Nothing else in
    // the builder calls the POST.
    if (!project) throw new Error("Publish the project first to create its private dashboard link.");
    const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}/host-key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset: true }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !HOST_KEY_PATTERN.test(data.hostKey || "")) throw new Error("The server did not return host access.");
    window.localStorage.setItem(`ttc-host-key-${project.id}`, data.hostKey);
    setHostKey(data.hostKey);
    return data.hostKey;
  }
  async function resetDashboardLink() {
    if (!project) { setDashboardLinkStatus("Publish the project first to create its private dashboard link."); return; }
    const confirmed = window.confirm("Reset the dashboard link? A new private dashboard link will be made, and every dashboard link you already handed out will stop working. Only do this if a link went to the wrong person or cannot be recovered.");
    if (!confirmed) return;
    try {
      await resetHostKey();
      setDashboardLinkStatus("Dashboard link reset. Copy the new private dashboard URL — the old links no longer work.");
    } catch { setDashboardLinkStatus("The dashboard link could not be reset. Try again."); }
  }
  async function ensureHostKey(): Promise<string> {
    // The dashboard link the builder opens or copies must carry the
    // key the live server still accepts. This browser's stored key is
    // reused while the server accepts it; a dead or missing local key
    // is RECOVERED from the server's stored copy — never replaced
    // here. Minting a replacement is reserved for the explicit owner
    // reset, so opening or copying from any browser can never kill a
    // link another device is using.
    if (project) {
      const stored = hostKey || window.localStorage.getItem(`ttc-host-key-${project.id}`) || "";
      if (HOST_KEY_PATTERN.test(stored)) {
        const check = await fetch(`/api/live/${encodeURIComponent(project.slug)}/cards`, { headers: { "x-host-key": stored }, cache: "no-store" }).catch(() => null);
        if (!check || check.ok) { if (stored !== hostKey) setHostKey(stored); return stored; }
      }
      const recovered = await fetchCurrentHostKey();
      if (recovered) return recovered;
    }
    throw new Error("This game's dashboard link cannot be shown on this browser yet. Use Reset dashboard link below to make a new one.");
  }
  async function openDashboard() {
    if (!project) return;
    // Open the tab synchronously so the browser does not block it,
    // then navigate it once the dashboard key is confirmed.
    const win = window.open("about:blank", "_blank", "noopener,noreferrer");
    try {
      const key = await ensureHostKey();
      const url = new URL(`${projectUrl}?key=${encodeURIComponent(key)}`, window.location.origin).toString();
      if (win) win.location.href = url;
      else setDashboardLinkStatus("Private dashboard link ready — use Copy private dashboard URL if the tab did not open.");
    } catch (error) {
      if (win) win.close();
      setDashboardLinkStatus(error instanceof Error && error.message ? error.message : "Publish the project first to create its private dashboard link.");
    }
  }
  async function copyDashboardLink() {
    if (!project) { setDashboardLinkStatus("Publish the project first to create its private dashboard link."); return; }
    try {
      const key = await ensureHostKey();
      const url = new URL(`${projectUrl}?key=${encodeURIComponent(key)}`, window.location.origin).toString();
      try { await navigator.clipboard.writeText(url); setDashboardLinkStatus("Private dashboard link copied. Send it to your phone or tablet."); }
      catch { window.prompt("Copy this private dashboard link for your phone or tablet:", url); }
    } catch (error) { setDashboardLinkStatus(error instanceof Error && error.message ? error.message : "Publish the project first to create its private dashboard link."); }
  }

  async function copyAudioLink() {
    if (!project) { setDashboardLinkStatus("Publish the project first to create its audio link."); return; }
    const url = new URL(projectUrl + "/audio", window.location.origin).toString();
    try { await navigator.clipboard.writeText(url); setDashboardLinkStatus("Audio URL copied. Open it in a regular browser window, tap the sound button there, and let your streaming software hear that window."); }
    catch { window.prompt("Copy this audio link:", url); }
  }

  async function previewYoutube(command: Record<string, unknown>): Promise<YouTubeState> {
    const action = command.action as YouTubeState["action"] | "stage" | "prepare" | "display" | "hide";
    let next: YouTubeState;
    if (action === "prepare") {
      // The Clip Card's prepare step, draft-side: verify the clip the
      // same way a stage does, then hold the complete staged card
      // backstage — invisible, player loading — until the host
      // displays it. Same shape as the live server's prepare.
      const card = safeYoutubeClipCard(command.card, defaultYoutubeClipCard(safeYoutubePlacement(command.placement)));
      const clip = card?.currentClip;
      if (!clip) throw new Error("Choose a video for the Clip Card first.");
      const response = await fetch("/api/youtube?" + new URLSearchParams({video:clip.videoId,region:String(command.region || "US")}), {cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Video is not embeddable.");
      const start = clip.startSeconds, end = clip.startSeconds + clip.durationSeconds;
      if (data.video.durationSeconds && (start >= data.video.durationSeconds || end > data.video.durationSeconds + 1)) throw new Error("Choose clip times within the video's length.");
      const frame = card.permanentCard.videoFrame, sticker = card.permanentCard.sticker;
      next = {action:"pause",backstage:true,card,videoId:data.video.id,title:data.video.title,durationSeconds:data.video.durationSeconds,startMuted:clip.muted,start,end,position:start,at:Date.now(),volume:clip.volume,
        placement:{x:frame.x/1280*100,y:frame.y/720*100,width:frame.width/1280*100,height:frame.height/720*100},
        sticker:{x:(sticker.x-frame.x)/frame.width*100,y:(sticker.y-frame.y)/frame.height*100,width:sticker.width/frame.width*100,height:sticker.height/frame.height*100},
        playbackId:crypto.randomUUID()};
    } else if (action === "display" || action === "hide") {
      // Display and hide act on the prepared card already held
      // backstage (or displayed) — same playbackId, no reload, no
      // reposition; the position resets to the clip's start.
      if (!youtubePreview?.card || youtubePreview.card.cardId !== YOUTUBE_CLIP_CARD_ID) throw new Error("Card is not ready.");
      if (action === "display" && !youtubePreview.backstage) throw new Error("Card is not ready.");
      if (action === "hide" && youtubePreview.backstage) throw new Error("Card is not ready.");
      next = {...youtubePreview,action:action === "display" ? "play" : "pause",backstage:action === "hide",position:youtubePreview.start,at:Date.now()};
      youtubeActualPosition.current = youtubePreview.start;
    } else if (action === "play" || action === "stage") {
      const response = await fetch("/api/youtube?" + new URLSearchParams({video:String(command.videoId),region:String(command.region || "US")}), {cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Video is not embeddable.");
      if (data.video.durationSeconds && (Number(command.start) >= data.video.durationSeconds || command.end != null && Number(command.end) > data.video.durationSeconds + 1)) throw new Error("Choose clip times within the video's length.");
      // A staged package lands on the draft overlay PAUSED, in its frame
      // with the bow sticker placed, exactly as it will land live.
      next = {action: action === "stage" ? "pause" : "play",videoId:data.video.id,title:data.video.title,durationSeconds:data.video.durationSeconds,startMuted:false,start:Number(command.start),end:command.end == null ? null : Number(command.end),position:Number(command.start),at:Date.now(),volume:Number(command.volume),placement:safeYoutubePlacement(command.placement),sticker:safeYoutubeSticker(command.sticker),playbackId:crypto.randomUUID()};
    } else {
      if (!youtubePreview || youtubePreview.action === "stop") throw new Error("No preview clip is active.");
      next = {...youtubePreview,action:action as YouTubeState["action"],position:youtubeActualPosition.current ?? youtubePosition(youtubePreview),at:Date.now()};
    }
    // The clip-card timer never starts on its own (Jessica, 2026-12-21):
    // preparing, displaying or hiding the clip card stops the clip
    // timer and returns it to its chosen value, so it sits still at
    // the full value until the host presses Start.
    if (action === "prepare" || action === "display" || action === "hide") runtime.resetClipTimer();
    if (action === "play") youtubeActualPosition.current = Number(command.start);
    setYoutubeFeedback(null); setYoutubePreview(next); if(action==="play") setAssetStatus("Testing YouTube in the audience preview. Use the controls below to pause, resume or hide it before publishing."); if(action==="stage") setAssetStatus("YouTube package is on the draft overlay, paused in its frame with the bow sticker placed. Press Play package on overlay to start it."); if(action==="prepare") setAssetStatus("Clip Card is prepared backstage on the draft overlay, ready to display. Use the Clip Card button to show it, then hide it.");
    return next;
  }
  // A reset returns the practice overlay to its opening — and never
  // touches the wheel (Jessica, 2026-12-20): the wheel is set the way
  // it is going to be set, period. No wheel question, no wheel restore.
  // The status box goes back to its starting state too: a wheel draw
  // from before the reset must not linger as the latest line.
  function resetDraftGame(){
    runtime.resetGame();
    if(youtubePreview&&youtubePreview.action!=="stop"){void previewYoutube({action:"stop"}).catch(()=>{});}
    setPreviewAction(null);setActiveTrivia(null);setTriviaAnswerRevealed(false);setTriviaConfig(null);setLastWheelDraw(null);
  }
  // Reset Turn (Jessica, 2026-12-21): the host pushes this at the
  // end of each turn to bring the staging overlay back to the
  // beginning of a turn — a playing clip stops, a showing
  // composition clears, the current trivia question clears, and
  // the wheel status goes back to its starting state. The
  // scoreboards, the question history and the game itself stay.
  function resetDraftTurn(){
    runtime.resetTurn();
    if(youtubePreview&&youtubePreview.action!=="stop"){void previewYoutube({action:"stop"}).catch(()=>{});}
    setPreviewAction(null);setActiveTrivia(null);setTriviaAnswerRevealed(false);setLastWheelDraw(null);
  }
  const TRIVIA_CONFIG = { categories: [] as any[] };
  function triggerTriviaQuestion(categoryIndex:number, questionIndex:number) {
    if (!project) return;
    const config = triviaConfig || TRIVIA_CONFIG;
    const category = config.categories[categoryIndex];
    const question = category.questions[questionIndex];
    if (question.used) return;
    setActiveTrivia(`${categoryIndex}:${questionIndex}`);
    setTriviaAnswerRevealed(false);
    const nextConfig = {
      ...config,
      categories: config.categories.map((c:any, ci:number) =>
        ci === categoryIndex
          ? { ...c, questions: c.questions.map((q:any, qi:number) => qi === questionIndex ? { ...q, used:true } : q) }
          : c
      )
    };
    setTriviaConfig(nextConfig);
    const latest = project;
    const trivia = (latest.gameTools || []).find(t => t.name === "Trivia Board");
    if (trivia) {
      persist({
        ...latest,
        gameTools: (latest.gameTools || []).map(t => t.id === trivia.id ? { ...t, config: nextConfig } : t),
        updatedAt: "just now"
      });
    }
    const channel = new BroadcastChannel(`ttc-draft-${project.id}`);
    channel.postMessage({ type:"TRIVIA_QUESTION", category:category.name, value:question.value, prompt:question.prompt, answer:question.answer, source:question.source, sourceUrl:question.sourceUrl });
    channel.close();
    setEventLog(v => [`${category.name} ${question.value} → question shown and consumed`, ...v].slice(0,4));
  }

  function revealTriviaAnswer(categoryIndex:number, questionIndex:number) {
    if (!project) return;
    setTriviaAnswerRevealed(true);
    const config = triviaConfig || TRIVIA_CONFIG;
    const category = config.categories[categoryIndex];
    const question = category.questions[questionIndex];
    const channel = new BroadcastChannel(`ttc-draft-${project.id}`);
    channel.postMessage({ type:"TRIVIA_ANSWER", category:category.name, value:question.value, prompt:question.prompt, answer:question.answer, source:question.source, sourceUrl:question.sourceUrl });
    channel.close();
    setEventLog(v => [`${category.name} ${question.value} → answer revealed`, ...v].slice(0,4));
  }

  function closeTriviaQuestion() {
    if (!project) return;
    const channel = new BroadcastChannel(`ttc-draft-${project.id}`);
    setActiveTrivia(null);
    setTriviaAnswerRevealed(false);
    channel.postMessage({ type:"TRIVIA_CLOSE" });
    channel.close();
    setEventLog(v => ["Trivia clue closed", ...v].slice(0,4));
  }

  async function regenerateTrivia(mode:"generate"|"source", categoryName?:string) {
    if (!project || triviaBusy) return;
    setTriviaBusy(true); setAssetStatus(categoryName ? `Finding sourced ${categoryName} questions…` : "Finding sourced trivia…");
    try {
      // Read through projectRef (kept in sync with state at render) so the
      // Jewel executor can run this exact function mid-task — after it has
      // already persisted this turn's draft changes — without the render
      // closure's older snapshot overwriting them. Button clicks see the
      // identical project either way.
      const latest = projectRef.current || project;
      const current = triviaConfig || TRIVIA_CONFIG;
      const categories = triviaTopics.length===5 ? triviaTopics : current.categories.map((c:any)=>c.name);
      const response = await fetch("/api/trivia",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,categories,category:categoryName || "",exclude:[...current.categories.flatMap((c:any)=>c.questions||[]),...latest.gameTools.flatMap(t=>Array.isArray(t.config.questions)?t.config.questions:[])]})});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || "Trivia generation failed.");
      const nextConfig = categoryName
        ? { ...current, categories: current.categories.map((c:any)=> data.categories?.[0]?.name===c.name ? data.categories[0] : c) }
        : { categories: data.categories || current.categories };
      const tools = latest.gameTools || [];
      const trivia = tools.find(t=>t.name==="Trivia Board");
      if(trivia) {
        const updatedTool = { ...trivia, config:nextConfig };
        persist({ ...latest, gameTools:tools.map(t=>t.id===trivia.id?updatedTool:t), updatedAt:"just now" });
      }
      setTriviaConfig(nextConfig);
      setAssetStatus(categoryName ? `${categoryName} regenerated.` : "Trivia board regenerated.");
    } catch(error) {
      setAssetStatus(error instanceof Error ? error.message : "Trivia generation failed.");
    } finally { setTriviaBusy(false); }
  }

  async function generateTriviaList(options?: { count: number; categories: string[]; baseProject: Project }) {
    if (!project || triviaListBusy) return;
    const target=Math.max(1,Math.min(500,options?.count || 25));
    const categories=options?.categories || [];
    setTriviaListBusy(true);
    const all:any[]=[],pending=new Map<string,any>();
    const key=(q:any)=>String(q.question||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const previousQuestions=(projectRef.current || options?.baseProject || project).gameTools.flatMap(t=>{const qs=Array.isArray(t.config.questions)?t.config.questions:[];const cats=Array.isArray(t.config.categories)?t.config.categories:[];return [...qs,...cats.flatMap((c:any)=>Array.isArray(c.questions)?c.questions:[])].map((q:any)=>({question:String(q.question||q.prompt||""),answer:String(q.answer||"")}))});
    let lastError="";
    try {
      const limit=Math.max(6,Math.ceil(target/10)*6);
      for(let attempt=0;all.length<target && attempt<limit;attempt++){
        setAssetStatus(`Searching additional sources · ${all.length}/${target} verified · attempt ${attempt+1}/${limit}`);
        try{
          const response=await fetch("/api/trivia-list",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({count:Math.min(10,target-all.length),categories,attempt,exclude:[...previousQuestions,...all,...pending.values()]})});
          const data=await response.json();
          if(!response.ok){lastError=data.error||"Source temporarily unavailable.";continue}
          for(const q of data.questions||[]){if(all.length<target && !all.some(x=>key(x)===key(q))){all.push({...q,verificationStatus:"verified"});pending.delete(key(q))}}
          for(const q of data.manualCandidates||[]){if(q.sourceUrl && !all.some(x=>key(x)===key(q)))pending.set(key(q),{...q,verificationStatus:"needs-review"})}
        }catch(error){lastError=error instanceof Error?error.message:"Source request failed."}
      }
      const review=Array.from(pending.values()).filter(q=>!all.some(x=>key(x)===key(q))).slice(0,target-all.length);
      const questions=[...all,...review];
      if(!questions.length)throw new Error(lastError||"No source-backed questions could be found. Try another category.");
      const base = projectRef.current || options?.baseProject || project;
      const tool:any={id:`trivia-list-${Date.now()}`,type:"trivia-list",name:uniqueTriviaListName((base.gameTools||[]).filter(t=>t.type==="trivia-list").map(t=>t.name),`Trivia Question List (${questions.length})`),enabled:true,inToolbox:true,config:{title:"Trivia Question List",requestedCount:target,suggestedCategories:categories,questions,verifiedCount:all.length,reviewCount:review.length}};
      const saved = {...base,gameTools:[...(base.gameTools||[]),tool],updatedAt:"just now"};
      persist(saved);
      const summary = `${all.length} verified; ${review.length} * need manual verification; ${target-questions.length} still missing. Review starred questions against their linked sources before use.`;
      setAssetStatus(summary);
      return {project:saved, summary};
    }catch(error){const message=error instanceof Error?error.message:"Trivia generation failed.";setAssetStatus(message);if(options)throw new Error(message)}
    finally{setTriviaListBusy(false)}
  }
  async function downloadTriviaPdf(questions: any[] = []) {
    if(!questions.length)return; const response=await fetch("/api/trivia-pdf",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({questions:questions.map(q=>({...q,question:q.question+(q.verificationStatus==="needs-review"?" * NEEDS MANUAL VERIFICATION":"")}))})});
    if(!response.ok){setAssetStatus("PDF download could not be created.");return;} const blob=await response.blob(); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url;a.download="ttcgamelab-trivia.pdf";a.click();URL.revokeObjectURL(url);
  }
  function addTriviaListToToolbox() {
    if(!project)return; const tools=project.gameTools||[]; const idx=[...tools].reverse().findIndex(t=>t.type==="trivia-list"); if(idx<0)return; const real=tools.length-1-idx;
    persist({...project,gameTools:tools.map((t,i)=>i===real?{...t,inToolbox:true}:t),updatedAt:"just now"}); setAssetStatus("Trivia Question List added to the Dashboard Toolbox.");
  }

  async function addGameTool(type: GameToolType) {
    if (!project || triviaBusy) return;
    // City Crime Scene is restricted to entitled accounts
    if (type === "city-crime-scene" && !ccssEntitled) {
      setAssetStatus("City Crime Scene is restricted to specific accounts.");
      return;
    }
    const latest = project;
    const existing = latest.gameTools || [];
    if (existing.some(t=>t.type===type && t.enabled)) { setAssetStatus("That template is already being customized in this project."); return; }
    const info = [...BOARD_LIBRARY, ...TOOL_LIBRARY].find(t=>t.type===type)!;
    const config = {...toolDefaults(type),...(type==='youtube'?{placement:youtubePlacement}:type==='trivia-board'?TRIVIA_CONFIG:{})};
    const tool: GameTool = { id: `${type}-${Date.now()}`, type, name: info.name, enabled:true, inToolbox: type !== "trivia-board" && type !== "blank-board", config };
    const next = { ...latest, gameTools:[...existing,tool], updatedAt:"just now" };
    // Boards open in the Board Designer first: the tool stays a draft (held outside the
    // project) until the designer explicitly saves it, so backing out creates nothing.
    if (type !== "blank-board" && type !== "trivia-board") persist(next);

    if(type === "youtube") { setPreviewMode("dashboard");setSideBySideTesting(true); setAssetStatus("YouTube tool is in your dashboard toolbox. Scroll down to it on the dashboard to search, then test in the paired previews."); return; }

    // Selecting a template starts a workspace creation. It is not in the dashboard toolbox yet.
    if (type !== "trivia-board" && type !== "blank-board") {
      setAssetStatus(`${info.name} is ready in the workspace. Customize it with the AI Creative Director, It is saved in your toolbox automatically. In Set the Stage, connect it to a dashboard button when you want to use it.`);
      return;
    }

    if (type === "blank-board") {
      setBoardDraft(tool);
      setBoardDesignerId(tool.id);
      setPreviewMode("overlay");
      setAssetStatus("Blank Board is ready in the workspace. Add or generate its background and describe interactive areas to the AI Creative Director.");
      return;
    }

    setBoardDraft(tool);
    setBoardDesignerId(tool.id);
    // Trivia Board starts with a sourced 5×5 board.
    // Seed it with a real sourced board immediately so Add never creates an invisible empty board.
    setTriviaConfig(TRIVIA_CONFIG);
    setTriviaTopics([]);
    setPreviewMode("overlay");
    setTriviaBusy(true);
    setAssetStatus("Trivia Board draft started. Building its default sourced 5×5 board for the audience overlay…");
    try {
      const response = await fetch("/api/trivia", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ mode:"generate" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Trivia generation failed.");
      const nextConfig = { categories: Array.isArray(data.categories) ? data.categories : [] };
      const current = projectRef.current;
      if (current && (current.gameTools || []).some(t=>t.id===tool.id)) {
        // The board was explicitly saved while generation ran: seed its questions in place.
        persist({ ...current, gameTools:(current.gameTools || []).map(t=>t.id===tool.id ? { ...t, config:nextConfig } : t), updatedAt:"just now" });
        setAssetStatus("5×5 Trivia Board is ready in the workspace. Customize its categories, questions, visuals and interactive areas with the AI Creative Director. Push it to the audience overlay only when it is finished.");
      } else {
        // Not saved yet: seed the draft the designer is holding. If the designer was
        // backed out of, the draft is gone and the generated board is discarded.
        setBoardDraft(draftTool => draftTool && draftTool.id===tool.id ? { ...draftTool, config:nextConfig } : draftTool);
        setAssetStatus("5×5 Trivia Board draft is ready. Customize its categories, questions, visuals and interactive areas in the board designer, then save the board to add it to your project.");
      }
      setTriviaConfig(nextConfig);
      setTriviaTopics(nextConfig.categories.map((category:any)=>String(category.name || "")));
    } catch (error) {
      setAssetStatus(error instanceof Error ? `Trivia Board draft started, but its default sourced questions could not be generated: ${error.message}` : "Trivia Board draft started, but its default questions could not be generated.");
    } finally { setTriviaBusy(false); }
  }
  function pushWorkspaceCreation(tool: GameTool) {
    if (!project) return;
    const isBoard = tool.type === "trivia-board" || tool.type === "blank-board";
    persist({ ...project, gameTools:(project.gameTools||[]).map(t=>t.id===tool.id ? { ...t, inToolbox:!isBoard || t.inToolbox, inOverlayBuild:isBoard || t.inOverlayBuild } : t), updatedAt:"just now" });
    setAssetStatus(isBoard ? `${tool.name} added to the Overlay Build.` : `${tool.name} added to the Dashboard Toolbox.`);
  }
  function addBlankDashboardButton() {
    if (!project) return;
    const id=`dashboard-button-${Date.now()}`;
    persist({ ...project, controls:[...project.controls,{ id, label:"NEW BUTTON", action:"", detail:"Unassigned dashboard button", buttonMode:"single", toolIds:[], chain:[] }], updatedAt:"just now" });
    setSelectedControlId(id); setPreviewMode("dashboard");
  }
  function assignToolToButton(controlId:string, tool:GameTool) {
    if (!project) return; const control=project.controls.find(c=>c.id===controlId); if(!control)return;
    const current=control.toolIds||[]; if(current.includes(tool.id))return;
    // YouTube search has no dashboard button (Jessica, 2026-12-19):
    // it cannot be assigned to one — assigning it would mint the
    // `tool.<id>` button that was removed. A button that already
    // carries a youtube tool (legacy) takes no second tool either.
    if (tool.type==="youtube" || current.some(id=>project.gameTools.find(t=>t.id===id)?.type==="youtube")) {setAssetStatus("YouTube search has no dashboard button — scroll down to it on the dashboard to search.");return;}
    if(current.length>=2){setAssetStatus("A dashboard button can hold a maximum of 2 tools.");return;}
    updateControl(controlId,{toolIds:[...current,tool.id],detail:[...current,tool.id].map(id=>project.gameTools?.find(t=>t.id===id)?.name).filter(Boolean).join(" + "),action:current.length===0?`tool.${tool.id}`:control.action});
  }
  function addChainStep(controlId:string, kind:"asset"|"composition"|"animation", refId:string, label:string) {
    if (!project) return; const control=project.controls.find(c=>c.id===controlId); if(!control)return;
    updateControl(controlId,{chain:[...(control.chain||[]),{id:`chain-${Date.now()}`,kind,refId,label,timing:{mode:"immediate"}}]});
  }
  function triggerGameTool(tool: GameTool) {
    if (!project) return;
    const channel = new BroadcastChannel(`ttc-draft-${project.id}`);
    channel.postMessage({ type:"GAME_TOOL_TRIGGER", tool });
    channel.close();
    setEventLog(v => [`${tool.name} → triggered on overlay`, ...v].slice(0,4));
  }


  function updateWheelField(field: "title" | "segments", value: string) { if (!project) return; const wheel = project.wheel || { enabled:true,title:"Game Wheel",segments:["Prize","Challenge","Bonus","Mystery"],spinning:false,visible:false }; persist({ ...project, wheel: { ...wheel, [field]: field === "segments" ? value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,12) : value }, updatedAt:"just now" }); }

  function spinWheel() { if (!project?.wheel?.enabled || project.wheel.segments.length < 2) return; const latest = project; persist({ ...latest, wheel: { ...latest.wheel, spinning: true, visible: true }, updatedAt:"just now" }); setTimeout(()=>{ const current = projectRef.current; if (!current?.wheel) return; const next = { ...current, wheel: { ...current.wheel, spinning: false, visible: false }, updatedAt: "just now" }; projectRef.current = next; setProject(next); void enqueueSave(next); }, 3200); }

  const historyRef = useRef<ReturnType<typeof useManualHistory> | null>(null);
  // THE one writer for the open project's document. Every whole-document
  // save — persist(), generation, uploads, asset deletion, the wheel,
  // undo, Save progress, publish — funnels through this queue: writes
  // land in the order they were enqueued, every object derives from the
  // page's current projectRef lineage, and a queued write whose revision
  // a newer save has overtaken never lands, so a stale snapshot cannot
  // silently overwrite newer state on the server (the lost-backdrop
  // failure: an unqueued direct save erased a generated asset that a
  // queued save had just landed, while the check-offs it earned stayed
  // behind). The returned promise resolves with the save's result once
  // this write lands, resolves undefined when a newer save carries the
  // state instead, and rejects when the write itself fails.
  function enqueueSave(next: Project, opts?: { publish?: boolean; hostKey?: string }): Promise<{ ok: boolean; hostKey?: string; hostKeyRetained?: boolean } | undefined> {
    const revision = ++saveRevision.current;
    queuedSaveRevisions.current.set(next.id, revision);
    // Heal the document (and its published snapshot) on every save
    // (site-wide, lib/sequence-repair healProjectDocument): a
    // per-press cycle button whose steps point at single-action
    // buttons that no longer exist shows nothing when pressed, a
    // wheel saved with the wrong segment order spins to the wrong
    // labels, and the live server resolves a posted controlId
    // against the SAVED project — so the repair must land in the
    // saved document, not just in memory. A project that needs no
    // repair comes back unchanged.
    const storedNext: Project = healProjectDocument({
      ...next,
      assets: next.assets.map(asset => asset.storageKey?.startsWith("projects/") ? asset : asset.storageKey ? { ...asset, url: undefined } : asset),
    });
    let settle: { resolve: (value: { ok: boolean; hostKey?: string } | undefined) => void; reject: (error: unknown) => void } = { resolve: () => undefined, reject: () => undefined };
    const written = new Promise<{ ok: boolean; hostKey?: string; hostKeyRetained?: boolean } | undefined>((resolve, reject) => { settle = { resolve, reject }; });
    // Fire-and-forget callers (persist) never await this promise; mark
    // its rejection handled here so it cannot surface as an unhandled
    // rejection. Awaiting callers still see the rejection themselves.
    written.catch(() => undefined);
    saveQueue.current = saveQueue.current.then(async () => {
      if (queuedSaveRevisions.current.get(next.id) !== revision) { settle.resolve(undefined); return; }
      try {
        const result = await saveProjectToServer(storedNext, opts?.publish, opts?.hostKey);
        lastSavedProject.current = storedNext;
        if (revision === saveRevision.current) setSaveStatus("Changes saved.");
        settle.resolve(result);
      } catch (error) {
        if (revision === saveRevision.current) {
          if (taskRunning.current) taskSaveError.current = error instanceof Error ? error.message : "Save failed";
          setSaveStatus("Save failed. Use Save progress to retry.");
          setAssetStatus(error instanceof Error ? error.message : "Project save failed.");
        }
        settle.reject(error);
      }
    });
    return written;
  }
  function persist(next: Project, opts?: { keepAiUndo?: boolean }) {
    // A stored City Crime Scene case title names the project: sync it here,
    // at the page's central save, so every flow that persists through this
    // page carries the title its creator gave the game.
    next = { ...next, name: titleFromProjectTools(next) };
    const prev = projectRef.current;
    if (prev && prev.id === next.id) historyRef.current?.recordHistory(prev);
    if (!opts?.keepAiUndo) setAiUndo(null);
    setSaveStatus("Saving changes…");
    projectRef.current = next;
    setProject(next);
    void enqueueSave(next);
  }
  const history = useManualHistory(projectRef, persist);
  historyRef.current = history;
  const { undo: undoManualEdit, redo: redoManualEdit, historyDepth, suppressHistory } = history;

  function applyTemplateToProject(templateId: string) {
    const current = projectRef.current || project;
    if (!current) return;
    // One Question Cards tool per project (owner ruling, 2026-11-12): a
    // project that already has one keeps it — the template's own card
    // tool and its buttons are skipped, everything else still applies.
    const added = instantiateTemplateTools(templateId, {
      ccssEntitled,
      projectHasQuestionCardTool: (current.gameTools || []).some(tool => tool.type === "question-card"),
    });
    if (!added || (!added.gameTools.length && !added.controls.length)) return;
    persist({ ...current, gameTools: [...current.gameTools, ...added.gameTools], controls: [...current.controls, ...added.controls], updatedAt: "just now" });
    setAssetStatus("Template added to your Library.");
  }

  function saveProjectTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;
    const name = projectTitleDraft.trim();
    if (!name) { setAssetStatus("Project title cannot be empty."); return; }
    if (name.length > 100) { setAssetStatus("Project title must be 100 characters or fewer."); return; }
    persist({ ...project, name, updatedAt: "just now" });
    setRenamingProject(false);
    setAssetStatus("Project title updated.");
  }

  const [confirmingProjectDelete, setConfirmingProjectDelete] = useState(false);
  const [assetPendingDelete, setAssetPendingDelete] = useState<{ asset: ProjectAsset; index: number } | null>(null);
  const [confirmingClearChat, setConfirmingClearChat] = useState(false);
  const [messagePendingRemove, setMessagePendingRemove] = useState<number | null>(null);

  function handleDeleteProject() {
    if (!project) return;
    setConfirmingProjectDelete(true);
  }

  async function doDeleteProject() {
    if (!project) return;
    try {
      await deleteProjectFromServer(project.id);
      window.location.href = "/projects";
    } catch (error) {
      setAssetStatus(error instanceof Error ? error.message : "Project deletion failed.");
    }
  }

  function handleDeleteAsset(asset: ProjectAsset, index?: number) {
    if (!project) return;
    // Name the exact copy by its index in project.assets. A bare key
    // cannot tell two copies of one file apart; resolving the index
    // from the key would pick the first copy — the original — when the
    // creator asked to delete the duplicate.
    const resolved = typeof index === "number" && index >= 0 && index < project.assets.length && assetKey(project.assets[index]) === assetKey(asset)
      ? index
      : resolveAssetIndex(project.assets, assetKey(asset), selectedAssetKey === assetKey(asset) ? selectedAssetOccurrence : 0);
    if (resolved < 0) { setAssetStatus("That asset is no longer in the project."); return; }
    setAssetPendingDelete({ asset, index: resolved });
  }

  async function doDeleteAsset(pending: { asset: ProjectAsset; index: number }) {
    if (!project) return;
    // Derive from projectRef — the page's current lineage — never the
    // render snapshot, and save through the guarded queue: a direct
    // save from a lagging snapshot could resurrect state another flow
    // had already moved past (or erase what it just added).
    const current = projectRef.current || project;
    // The copy at that index must still be the one the creator picked:
    // if another flow moved the list since the confirm opened, refuse
    // rather than delete the wrong copy.
    if (pending.index < 0 || pending.index >= current.assets.length || assetKey(current.assets[pending.index]) !== assetKey(pending.asset)) {
      setAssetStatus("That asset changed — open it again and delete it from there.");
      return;
    }
    // One copy only, by index (lib/asset-deletion): the shared storage
    // file and the pool memberships survive while any copy remains.
    const result = deleteLibraryAsset(current, pending.index);
    const next = result.project;
    try {
      projectRef.current = next;
      setProject(next);
      await enqueueSave(next);
      if (result.deleteStorageKey) await deleteStoredAsset(result.deleteStorageKey);
      setProject(await hydrateProjectAssets(next));
      if (pending.index === selectedAssetIndex) selectAsset(null);
      setAssetStatus("Asset deleted.");
    } catch (error) {
      setAssetStatus(error instanceof Error ? error.message : "Asset deletion failed.");
    }
  }

  const [toolPendingDelete, setToolPendingDelete] = useState<GameTool | null>(null);

  function handleDeleteTool(tool: GameTool) {
    if (!project) return;
    setToolPendingDelete(tool);
  }

  async function doDeleteTool(tool: GameTool) {
    if (!project) return;
    // Same discipline as doDeleteAsset: derive from projectRef — the
    // page's current lineage — never the render snapshot, and save
    // through the guarded queue. The cascade itself (the tool's own
    // dashboard buttons, its overlay placement, its card state — but
    // never its question list or any asset) lives in lib/tool-removal.
    const current = projectRef.current || project;
    if (!(current.gameTools || []).some(item => item.id === tool.id)) return;
    const next = { ...removeGameTool(current, tool.id), updatedAt: "just now" };
    try {
      projectRef.current = next;
      setProject(next);
      await enqueueSave(next);
      setProject(await hydrateProjectAssets(next));
      setAssetStatus(`Tool "${tool.name}" deleted.`);
    } catch (error) {
      setAssetStatus(error instanceof Error ? error.message : "Tool deletion failed.");
    }
  }

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    if (!project) return;
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setAddedPlaylist(null);
    setAssetStatus(files.length === 1 ? `Uploading ${files[0].name}…` : `Uploading ${files.length} files…`);
    try {
      const zipFiles = files.filter(file => isZipFileName(file.name));
      const triviaFiles = files.filter(file => isTriviaTextFileName(file.name));
      const plainFiles = files.filter(file => !isZipFileName(file.name) && !isTriviaTextFileName(file.name));
      // Plain uploads are filed in the project the moment they land —
      // in the project, never placed on the overlay — stamped exactly
      // like the zip tracks below (filing consistency, 2026-11-12).
      const uploaded = (await Promise.all(plainFiles.map(file => storeUploadedAsset(project.id, file)))).map(asset => ({ ...asset, inProject: true, inOverlayBuild: false }));
      // Zip import (owner spec, 2026-12-03; re-reported 2026-12-11):
      // ANY .zip is unpacked in the browser and every picture, video
      // and song inside — the same media kinds a single upload
      // accepts — goes through the same upload path as a single
      // file, filed in the project like any upload (in the library,
      // never placed on the overlay or dashboard). Before anything
      // from a zip is added, the creator is prompted: everything in
      // ONE pool named after the zip, or INDIVIDUAL files in the
      // library. Cancelling adds nothing from that zip. Non-media
      // entries are skipped and reported by kind; system junk
      // (__MACOSX, dotfiles) is ignored — the planning rules live in
      // lib/zip-playlist.
      // Each file is uploaded on its own: one file failing (an
      // oversized file, a hiccup) must not throw away the rest of
      // the zip, and a zip that cannot be opened at all must not
      // throw away the other files in the same upload. Failed files
      // are collected by name and reported in the completion note.
      const zipImports: { zipName: string; choice: "pool" | "individual" | null; assets: { asset: ProjectAsset; kind: ZipMediaKind }[]; counts: Record<ZipMediaKind, number>; skippedNote: string; failed: string[]; openError?: string }[] = [];
      for (const zipFile of zipFiles) {
        setAssetStatus(`Unpacking ${zipFile.name}…`);
        let entries: ReturnType<typeof unzipSync>;
        try {
          entries = unzipSync(new Uint8Array(await zipFile.arrayBuffer()));
        } catch {
          zipImports.push({ zipName: zipFile.name, choice: null, assets: [], counts: { audio: 0, video: 0, image: 0 }, skippedNote: "", failed: [], openError: `${zipFile.name} couldn't be opened — it may be damaged, so nothing was added from it.` });
          continue;
        }
        const plan = planZipImport(Object.keys(entries));
        const skippedNote = describeZipSkipped(plan.skipped);
        if (!plan.entries.length) {
          zipImports.push({ zipName: zipFile.name, choice: null, assets: [], counts: plan.counts, skippedNote, failed: [] });
          continue;
        }
        const choice = await askZipDestination(zipFile.name, describeZipContents(plan.counts));
        if (!choice) {
          zipImports.push({ zipName: zipFile.name, choice: null, assets: [], counts: plan.counts, skippedNote, failed: [] });
          continue;
        }
        setAssetStatus(`Adding ${describeZipContents(plan.counts)} from ${zipFile.name}…`);
        const assets: { asset: ProjectAsset; kind: ZipMediaKind }[] = [];
        const failed: string[] = [];
        for (const entry of plan.entries) {
          try {
            const bytes = entries[entry.path];
            const exactBytes = new Uint8Array(bytes.byteLength);
            exactBytes.set(bytes);
            const stored = await storeUploadedAsset(project.id, new File([exactBytes], entry.name, { type: entry.mimeType }));
            assets.push({ asset: { ...stored, inProject: true, inOverlayBuild: false }, kind: entry.kind });
          } catch {
            failed.push(entry.name);
          }
        }
        zipImports.push({ zipName: zipFile.name, choice, assets, counts: plan.counts, skippedNote, failed });
      }
      // Plain-text trivia uploads (owner request, 2026-11-09): a .txt
      // of the creator's own questions is read as text — never stored
      // as a media asset — and parsed into a new question list named
      // after the file, created below alongside the other upload
      // outcomes. The parsing rules live in lib/trivia-upload.
      const triviaUploads: { fileName: string; result: TriviaUploadResult }[] = [];
      for (const triviaFile of triviaFiles) {
        setAssetStatus(`Reading ${triviaFile.name}…`);
        triviaUploads.push({ fileName: triviaFile.name, result: parseTriviaText(await triviaFile.text()) });
      }
      const hydratedUploaded = (await Promise.all([...uploaded, ...zipImports.flatMap(zipImport => zipImport.assets.map(entry => entry.asset))].map(asset => hydrateAsset(asset)))).map(asset => backgroundIntent && isImage(asset) ? { ...asset, role: "background" as const, inProject: true, inOverlayBuild: false } : asset);
      // Derive from projectRef and save through the guarded queue: the
      // render snapshot in `project` can lag changes another flow just
      // made, and a direct save built on it would erase them on the
      // server — the same stale-save loss as any other unqueued writer.
      const latest = projectRef.current || project;
      let nextPools = latest.assetPools || [];
      let poolsChanged = false;
      const playlistNotes: string[] = [];
      const createdPlaylists: { poolName: string; tracks: ProjectAsset[] }[] = [];
      for (const zipImport of zipImports) {
        if (zipImport.openError) {
          playlistNotes.push(zipImport.openError);
          continue;
        }
        if (!zipImport.choice) {
          // No choice means either the zip held no accepted media or
          // the creator cancelled the prompt — either way nothing
          // from it was added, and the note says which, plainly.
          const heldMedia = zipImport.counts.audio + zipImport.counts.video + zipImport.counts.image > 0;
          playlistNotes.push(heldMedia
            ? `Nothing was added from ${zipImport.zipName} — you cancelled, so its ${describeZipContents(zipImport.counts)} stayed out. Upload it again whenever you're ready.`
            : `${zipImport.zipName} had no pictures, videos or songs in it, so nothing was added.`);
          if (zipImport.skippedNote) playlistNotes.push(`Skipped ${zipImport.skippedNote} in ${zipImport.zipName} — only pictures, videos and audio are added from a zip.`);
          continue;
        }
        if (!zipImport.assets.length) {
          playlistNotes.push(`None of the files from ${zipImport.zipName} could be added: ${zipImport.failed.join(", ")}. Nothing was made from it — please try those files again.`);
          if (zipImport.skippedNote) playlistNotes.push(`Skipped ${zipImport.skippedNote} in ${zipImport.zipName} — only pictures, videos and audio are added from a zip.`);
          continue;
        }
        const addedCounts: Record<ZipMediaKind, number> = { audio: 0, video: 0, image: 0 };
        for (const entry of zipImport.assets) addedCounts[entry.kind] += 1;
        const addedWords = describeZipContents(addedCounts);
        if (zipImport.choice === "pool") {
          const poolName = playlistPoolName(zipImport.zipName, nextPools.map(pool => pool.name));
          const created = createAssetPool(nextPools, poolName, zipImport.assets.map(entry => entry.asset.storageKey || entry.asset.name));
          nextPools = created.pools;
          poolsChanged = true;
          // A pool holding songs keeps its playlist player at the
          // upload spot, exactly as a song zip always has; the
          // player's queue is the pool's audio members only.
          const audioKeys = new Set(zipImport.assets.filter(entry => entry.kind === "audio").map(entry => entry.asset.storageKey || entry.asset.name));
          if (audioKeys.size) createdPlaylists.push({ poolName: created.pool.name, tracks: created.pool.assetKeys.filter(poolKey => audioKeys.has(poolKey)).map(poolKey => hydratedUploaded.find(asset => (asset.storageKey || asset.name) === poolKey)).filter((asset): asset is ProjectAsset => Boolean(asset)) });
          const allSongs = addedCounts.audio === zipImport.assets.length;
          playlistNotes.push(allSongs
            ? `Added the “${poolName}” playlist — ${zipImport.assets.length} ${zipImport.assets.length === 1 ? "track" : "tracks"} from ${zipImport.zipName}, saved in your asset pools.`
            : `Added the “${poolName}” pool — ${addedWords} from ${zipImport.zipName}, saved in your asset pools.`);
        } else {
          playlistNotes.push(`Added ${addedWords} from ${zipImport.zipName} to your library as individual files.`);
        }
        if (zipImport.skippedNote) playlistNotes.push(`Skipped ${zipImport.skippedNote} in ${zipImport.zipName} — only pictures, videos and audio are added from a zip.`);
        if (zipImport.failed.length) playlistNotes.push(`${zipImport.failed.length} ${zipImport.failed.length === 1 ? "file" : "files"} from ${zipImport.zipName} couldn't be added: ${zipImport.failed.join(", ")}. Everything else was added.`);
      }
      // Each parsed .txt becomes ONE new trivia-list tool named after
      // its file — the same tool shape a generated list is saved as,
      // with its questions cleaned by the same cleaner every other
      // trivia-list write goes through — so the uploaded list is
      // usable and customizable everywhere existing lists are. A file
      // with no usable questions creates nothing.
      let nextTools = latest.gameTools || [];
      let toolsChanged = false;
      const triviaNotes: string[] = [];
      triviaUploads.forEach((upload, uploadIndex) => {
        const { result } = upload;
        if (!result.questions.length) {
          triviaNotes.push(`No trivia questions could be read from ${upload.fileName}, so nothing was added. The file needs each question laid out like “Q: Your question?” then “A: The answer”, with a blank line between questions.`);
          return;
        }
        const listName = uniqueTriviaListName(nextTools.filter(t => t.type === "trivia-list").map(t => t.name), triviaListBaseName(upload.fileName));
        const questions = cleanTriviaQuestions(result.questions.map(q => ({ question: q.question, answer: q.answer, ...(q.category ? { category: q.category } : {}), ...(q.options ? { options: q.options, correctIndex: q.correctIndex } : {}) })));
        const tool: GameTool = { id: `trivia-list-${Date.now()}-${uploadIndex}`, type: "trivia-list", name: listName, enabled: true, inToolbox: true, config: { title: listName, questions } };
        nextTools = [...nextTools, tool];
        toolsChanged = true;
        triviaNotes.push(`Added ${questions.length} trivia ${questions.length === 1 ? "question" : "questions"} from ${upload.fileName} as a new list “${listName}”.`);
        if (result.skipped) triviaNotes.push(`${result.skipped} ${result.skipped === 1 ? "entry was" : "entries were"} skipped in ${upload.fileName} — each question needs a question and an answer.`);
        if (result.duplicates) triviaNotes.push(`${result.duplicates} duplicate ${result.duplicates === 1 ? "question was" : "questions were"} left out of ${upload.fileName}.`);
        if (result.cappedCount) triviaNotes.push(`${upload.fileName} had more than 500 questions — only the first 500 were added to “${listName}”.`);
      });
      const savedProject = { ...latest, assets: [...latest.assets, ...hydratedUploaded], ...(poolsChanged ? { assetPools: nextPools } : {}), ...(toolsChanged ? { gameTools: nextTools } : {}), updatedAt: "just now" };
      projectRef.current = savedProject;
      setProject(savedProject);
      await enqueueSave(savedProject);
      if (backgroundIntent && hydratedUploaded.length === 1 && (isImage(hydratedUploaded[0])||isVideo(hydratedUploaded[0]))) setBackgroundDestinationKey(hydratedUploaded[0].storageKey||hydratedUploaded[0].name);
      setBackgroundIntent(false);
      const notes: string[] = [];
      if (uploaded.length) notes.push(uploaded.length === 1 ? `${uploaded[0].name} uploaded and saved` : `${uploaded.length} files uploaded and saved`);
      notes.push(...playlistNotes);
      notes.push(...triviaNotes);
      setAssetStatus(notes.join(" "));
      const newestPlaylist = createdPlaylists[createdPlaylists.length - 1];
      if (newestPlaylist) setAddedPlaylist({ projectId: project.id, poolName: newestPlaylist.poolName, tracks: newestPlaylist.tracks });
    } catch (error) {
      setAssetStatus(error instanceof Error ? error.message : "The file could not be added.");
    } finally {
      event.target.value = "";
    }
  }

  // Panel-facing entry point: while a generation is running, new requests join
  // a queue and start automatically instead of being refused.
  async function queueOrGenerate(type: GeneratorType, explicitPrompt?: string, options?: GenerateOptions) {
    if (generationBusyRef.current || assetBusy) {
      if (project && !options?.pendingVideo && !options?.baseProject) {
        setGenerationQueue(queue => [...queue, { type, prompt: explicitPrompt || "", options, projectId: project.id }]);
        setAssetStatus(`Queued: your ${type} will start automatically when the current generation finishes.`);
      }
      return;
    }
    generationBusyRef.current = true;
    try {
      await generateAsset(type, explicitPrompt, options);
    } finally {
      generationBusyRef.current = false;
    }
  }

  async function generateAsset(type: GeneratorType, explicitPrompt?: string, options?: GenerateOptions) {
    if (!project || assetBusy) return;
    const origin = project.id;
    const checkGenerationScope = () => { if (!workspaceMounted.current || projectRef.current?.id !== origin) throw new Error("The generation finished after you left its project. Return to that project; do not submit duplicate generations."); };
    let promptImage = "";
    const referenceKey = options?.pendingVideo ? "" : options?.sourceKey !== undefined ? options.sourceKey : type === "video" ? videoReferenceKey : "";
    if ((type === "video" || type === "image") && referenceKey) {
      const selectedAsset = project.assets.find(asset => (asset.storageKey || asset.name) === referenceKey);
      if (!selectedAsset) { setAssetStatus("The selected reference image is no longer available."); return; }
      try {
        const hydrated = await hydrateAsset(selectedAsset);
        promptImage = hydrated.url || "";
      } catch {}
      if (!promptImage) { setAssetStatus("The selected reference image could not be loaded. Refresh the project and try again."); return; }
    }
    // A direct reference URL rather than a project asset: the Plinko
    // board artwork generation restyles the shipped board, which lives
    // at a public path instead of in this project's assets. The
    // generate route accepts an HTTPS reference on both image rungs
    // (fal's edit model and the Agnes fallback alike).
    if (!promptImage && type === "image" && options?.referenceUrl) promptImage = options.referenceUrl;
    // Voice cloning: when a voice generation names one of the project's
    // own saved audio or video clips as its source, hydrate that clip to
    // the URL the clone tool reads. The clip resolves through
    // lib/voice-reference — the same resolution the executor's clone
    // guard used, so the clip that was recognized is the clip that is
    // loaded. The page passes the tool name and the transcript through
    // untouched — the shared voice registry is read by Jewel's action
    // checker and the generate route, never by this page.
    let referenceAudioUrl = "";
    if (type === "voice" && referenceKey) {
      const selectedAsset = resolveVoiceReference(project.assets, referenceKey);
      if (selectedAsset && (isAudio(selectedAsset) || isVideo(selectedAsset))) {
        try {
          const hydrated = await hydrateAsset(selectedAsset);
          referenceAudioUrl = hydrated.url || "";
        } catch {}
        if (!referenceAudioUrl) { setAssetStatus("The reference clip could not be loaded. Refresh the project and try again."); return; }
      }
    }
    const requested = (explicitPrompt || "").trim();
    if (!requested) { setAssetStatus(`Describe the ${type} you want to generate.`); return; }
    setAssetBusy(true);
    setAssetStatus(type === "video" && promptImage ? "Generating video from reference image…" : `Generating ${type}…`);

    try {
      if (type === "video" && promptImage) { setAssetStatus("Preparing the reference for the horizontal overlay…"); promptImage = await landscapeAnimationReference(promptImage); }
      let data: any = options?.pendingVideo;
      if (!data) {
      const response = await fetch("/api/generate-asset", {
        signal: AbortSignal.timeout(type === "video" ? 60000 : 180000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: type === "video" ? `${requested.trim()} Avoid any readable text, words, letters, numbers, logos or signage in the scene.` : requested.trim(), type, ...(promptImage ? { promptImage } : {}), ...(type === "image" ? { aspectRatio: options?.aspectRatio || "16:9" } : {}), ...(options?.voice ? { voice: options.voice } : {}), ...(options?.voiceTool ? { voiceTool: options.voiceTool } : {}), ...(referenceAudioUrl ? { referenceAudioUrl } : {}), ...(type === "voice" && options?.referenceText ? { referenceText: options.referenceText } : {}), ...(typeof options?.stability === "number" ? { stability: options.stability } : {}), ...(type === "video" ? { durationSeconds: options?.durationSeconds } : {}), ...(type === "sfx" ? { durationSeconds: options?.durationSeconds } : {}), ...(type === "music" ? { durationSeconds: options?.durationSeconds, lyrics: options?.lyrics, instrumental: options?.instrumental } : {}) }),
      });
      data = await response.json();
      if (!response.ok) throw new Error(data.error || `${type} generation failed.`);
      }

      let url = data.url || data.audio_url || data.audioUrl || data.output_url || "";
      if (type === "image" && data.requestId) {
        url = await pollImageGeneration(String(data.requestId), String(data.statusUrl || ""), String(data.responseUrl || ""), String(data.model || ""), setAssetStatus);
      }
      if (type === "music" && data.requestId) {
        setAssetStatus("Music queued with fal.ai. Waiting for the finished song…");
        let completed = false;
        for (let attempt = 0; attempt < 300; attempt += 1) {
          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusResponse = await fetch(`/api/generate-asset/music-status?id=${encodeURIComponent(String(data.requestId))}&statusUrl=${encodeURIComponent(data.statusUrl || "")}&responseUrl=${encodeURIComponent(data.responseUrl || "")}&model=${encodeURIComponent(data.model || "")}`, { cache: "no-store" });
          const statusData = await statusResponse.json().catch(() => ({}));
          if (!statusResponse.ok) throw new Error(typeof statusData.error === "string" ? statusData.error : "Unable to check music generation status.");
          if (statusData.status === "failed") throw new Error(statusData.error || "Music generation failed.");
          if (statusData.status === "completed" && statusData.url) {
            url = String(statusData.url);
            completed = true;
            break;
          }
          if (attempt % 10 === 0) setAssetStatus(statusData.queuePosition != null ? `Music queued: ${statusData.queuePosition} ahead…` : "Music is still generating…");
        }
        if (!completed) throw new Error("Music is still processing on fal.ai. The request may complete later; please avoid submitting duplicate generations.");
      }
      if (type === "video" && data.videoId) {
        checkGenerationScope();
        const current = projectRef.current || project;
        if (!current.pendingVideos?.some(job => job.videoId === String(data.videoId))) {
          persist({ ...current, pendingVideos: [...(current.pendingVideos || []), { videoId: String(data.videoId), model: data.model, prompt: requested, durationSeconds: data.durationSeconds }] });
          await saveQueue.current;
        }
        setAssetStatus("Video request saved. Waiting for the provider…");
        const videoWaitStartedAt = Date.now();
        url = await waitForGeneratedVideo(
          String(data.videoId),
          data.model || "agnes-video-2.5-flash",
          () => { const elapsedSeconds = Math.floor((Date.now() - videoWaitStartedAt) / 1000); setAssetStatus(`Generating video… ${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, "0")} elapsed. Videos usually take a few minutes.`); },
        );
      }
      if (!url) throw new Error(`${type} generation returned no asset output.`);

      checkGenerationScope();
      const latest = projectRef.current || options?.baseProject || project;
      const typeLabel = `${type[0].toUpperCase()}${type.slice(1)}`;
      const promptWords = requested.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).slice(0, 8).join(" ");
      const baseName = promptWords ? `${(promptWords.charAt(0).toUpperCase() + promptWords.slice(1)).slice(0, 48)} — ${typeLabel}` : `${typeLabel} ${latest.assets.length + 1}`;
      let name = baseName;
      for (let suffix = 2; latest.assets.some(asset => asset.name === name); suffix += 1) name = `${baseName} ${suffix}`;
      const generatedAsset = { name, type: data.model || type, url, ...(type === "music" ? { durationSeconds: data.durationSeconds } : {}) };

      setAssetStatus(`Saving generated ${type} to your assets…`);
      const storedAsset = await storeGeneratedAsset(project.id, generatedAsset);
      checkGenerationScope();
      const generation: ProjectAssetGeneration = { type, prompt: requested, ...(options?.aspectRatio ? { aspectRatio: options.aspectRatio } : {}), ...(options?.durationSeconds ? { durationSeconds: options.durationSeconds } : {}), ...(options?.lyrics ? { lyrics: options.lyrics } : {}), ...(options?.instrumental ? { instrumental: true } : {}), ...(options?.voice ? { voice: options.voice } : {}), ...(options?.voiceTool ? { voiceTool: options.voiceTool } : {}), ...(options?.referenceText ? { referenceText: options.referenceText } : {}), ...(typeof options?.stability === "number" ? { stability: options.stability } : {}), ...(referenceKey ? { sourceKey: referenceKey } : {}) };
      const fittedAsset: ProjectAsset = type === "image" || type === "video" ? { ...storedAsset, generation, edits: { ...storedAsset.edits, fit: "contain" } } : { ...storedAsset, generation };
      const currentAfterStore = projectRef.current || latest;
      // Media generated inside a project is filed INTO that project at
      // generation time (lib/asset-filing): inProject, with the role
      // "+ Add to Project" would give it, so it stands on the project's
      // own shelves right away — the creator never has to leave the
      // project and hunt the workspace library for something Jewel
      // just made here. Filing is not placing (lib/asset-filing): the
      // asset is stamped inOverlayBuild false and reaches the overlay
      // only through a placement action. The background-intent flow
      // files its backdrop the same way; its destination chooser then
      // decides the placement (overlay now, a card, or the shelf).
      const asset: ProjectAsset = !options && backgroundIntent && (type === "image"||type === "video")
        ? { ...fittedAsset, role: "background", inProject: true, inOverlayBuild: false }
        : fileGeneratedAsset(currentAfterStore, fittedAsset, { backdropEligible: options?.backdropEligible ?? !options?.forCaseItem });
      const savedProject = { ...currentAfterStore, pendingVideos: type === "video" ? (currentAfterStore.pendingVideos || []).filter(job => job.videoId !== String(data.videoId)) : currentAfterStore.pendingVideos, assets: [...currentAfterStore.assets, asset], updatedAt: "just now" };
      projectRef.current = savedProject;
      setProject(savedProject);
      // Through the guarded queue, never a direct save: this is the
      // write that once landed a generated backdrop which an unqueued
      // stale save then erased from the server while its check-offs
      // stayed behind. In the queue, the asset's write is ordered with
      // every other save and cannot be overtaken by an older snapshot.
      await enqueueSave(savedProject);
      if (backgroundIntent && (type === "image"||type === "video")) setBackgroundDestinationKey(asset.storageKey||asset.name);
      setBackgroundIntent(false);
      setAssetStatus(`${name} generated and saved`);
      return { project: savedProject, name };
    } catch (error) {
      const message = error instanceof Error ? error.message : `${type} generation failed.`;
      setAssetStatus(message);
      if (options) throw new Error(message);
    } finally {
      setAssetBusy(false);
    }
  }

  // A Plinko board's OWN artwork (lib/plinko-art): when Jewel creates
  // a board — or a draft edit restyles one — the site generates the
  // board's artwork text-to-image from the code-built prompt and the
  // creator's style words through the same generateAsset funnel as
  // every Jewel image (no reference image — a reference restyle made
  // every board a near-copy of the shipped board and defeated the
  // creator's theme), then writes the saved asset's key onto
  // the tool's config (the ccssAttach pattern: generate first, attach
  // by key once the stored identity exists). The targets must already
  // be persisted — generation threads from the current project — so
  // callers persist the tool first. A failure never loses the board:
  // it keeps the shipped artwork, and the caller tells the creator
  // plainly that its own artwork did not come through.
  async function generatePlinkoBoardArt(targets: GameTool[], onProgress?: (line: string) => void): Promise<{ succeeded: string[]; failed: string[] }> {
    const succeeded: string[] = [], failed: string[] = [];
    for (const target of targets) {
      const current = projectRef.current;
      const tool = current?.gameTools.find(t => t.id === target.id && t.type === "plinko");
      if (!current || !tool) { failed.push(target.name); continue; }
      onProgress?.(`Creating the board artwork for ${tool.name}…`);
      try {
        const generated = await generateAsset("image", plinkoBoardArtPrompt(plinkoArtStyleOf(tool.config)), { sourceKey: null, baseProject: current, aspectRatio: "auto", backdropEligible: false });
        if (!generated) throw new Error("The board artwork generation did not start.");
        const lineage = projectRef.current || generated.project;
        const stored = [...lineage.assets].reverse().find(a => a.name === generated.name) || [...generated.project.assets].reverse().find(a => a.name === generated.name);
        const artKey = stored ? (stored.storageKey || stored.name) : "";
        if (!artKey) throw new Error("The generated board artwork was not saved.");
        const patched = applyBuildChanges(lineage, { gameTools: [{ id: tool.id, config: { [PLINKO_BOARD_ART_FIELD]: artKey } }] });
        if (!patched.applied || patched.warnings.length) throw new Error("The board artwork could not be attached to the board.");
        persist(patched.project);
        succeeded.push(tool.name);
      } catch {
        failed.push(tool.name);
      }
    }
    return { succeeded, failed };
  }

  // The other chance games' OWN artwork (lib/chance-art): the same
  // pattern as the Plinko board art above — when Jewel creates a Game
  // Wheel, Dice, Higher or Lower, or Cliffhanger, or
  // a draft edit restyles one, the site generates the tool's artwork
  // from the creator's style words through the same generateAsset
  // funnel as every Jewel image, then writes the saved asset's key
  // onto the tool's config. These tools ship no artwork file to
  // restyle from, so the generation is text-to-image. The targets
  // must already be persisted — generation threads from the current
  // project — so callers persist the tool first. A failure never
  // loses the tool: it keeps its standard design, and the caller
  // tells the creator plainly that its own artwork did not come
  // through.
  async function generateChanceArt(targets: GameTool[], onProgress?: (line: string) => void): Promise<{ succeeded: string[]; failed: string[] }> {
    const succeeded: string[] = [], failed: string[] = [];
    for (const target of targets) {
      const current = projectRef.current;
      const tool = current?.gameTools.find(t => t.id === target.id && isChanceArtType(t.type));
      if (!current || !tool) { failed.push(target.name); continue; }
      onProgress?.(`Creating the artwork for ${tool.name}…`);
      try {
        const generated = await generateAsset("image", chanceArtPrompt(tool.type, chanceArtStyleOf(tool.config)), { sourceKey: null, baseProject: current, aspectRatio: "auto", backdropEligible: false });
        if (!generated) throw new Error("The artwork generation did not start.");
        const lineage = projectRef.current || generated.project;
        const stored = [...lineage.assets].reverse().find(a => a.name === generated.name) || [...generated.project.assets].reverse().find(a => a.name === generated.name);
        const artKey = stored ? (stored.storageKey || stored.name) : "";
        if (!artKey) throw new Error("The generated artwork was not saved.");
        const patched = applyBuildChanges(lineage, { gameTools: [{ id: tool.id, config: { [CHANCE_ART_KEY_FIELD]: artKey } }] });
        if (!patched.applied || patched.warnings.length) throw new Error("The artwork could not be attached to the tool.");
        persist(patched.project);
        succeeded.push(tool.name);
      } catch {
        failed.push(tool.name);
      }
    }
    return { succeeded, failed };
  }

  // A wheel's FACE (lib/chance-art): the disc itself, generated from
  // the creator's style words through the same generateAsset funnel as
  // every Jewel image, then filed and stored on the tool's config as
  // faceArtKey. A wheel with no face artwork is not a finished tool:
  // if the face generation fails, the wheel is flagged faceArtMissing
  // — it keeps showing the shipped default face, never the flat disc —
  // and the caller tells the creator plainly that the wheel is not
  // finished. A later retry (wheelFaceArtTargets picks flagged wheels
  // up again) clears the flag on success.
  async function generateWheelFaceArt(targets: GameTool[], onProgress?: (line: string) => void): Promise<{ succeeded: string[]; failed: string[] }> {
    const succeeded: string[] = [], failed: string[] = [];
    for (const target of targets) {
      const current = projectRef.current;
      const tool = current?.gameTools.find(t => t.id === target.id && t.type === "wheel");
      if (!current || !tool) { failed.push(target.name); continue; }
      onProgress?.(`Creating the wheel face for ${tool.name}…`);
      try {
        const face = await generateAsset("image", wheelFaceArtPrompt(chanceArtStyleOf(tool.config)), { sourceKey: null, baseProject: current, aspectRatio: "auto", backdropEligible: false });
        if (!face) throw new Error("The wheel-face generation did not start.");
        const lineage = projectRef.current || face.project;
        const stored = [...lineage.assets].reverse().find(a => a.name === face.name) || [...face.project.assets].reverse().find(a => a.name === face.name);
        const faceKey = stored ? (stored.storageKey || stored.name) : "";
        if (!faceKey) throw new Error("The generated wheel face was not saved.");
        const patched = applyBuildChanges(lineage, { gameTools: [{ id: tool.id, config: { [WHEEL_FACE_ART_KEY_FIELD]: faceKey, [WHEEL_FACE_ART_MISSING_FIELD]: false } }] });
        if (!patched.applied || patched.warnings.length) throw new Error("The wheel face could not be attached to the tool.");
        persist(patched.project);
        succeeded.push(tool.name);
      } catch {
        failed.push(tool.name);
        const flagged = applyBuildChanges(projectRef.current || current, { gameTools: [{ id: tool.id, config: { [WHEEL_FACE_ART_MISSING_FIELD]: true } }] });
        if (flagged.applied && !flagged.warnings.length) persist(flagged.project);
      }
    }
    return { succeeded, failed };
  }


  function placeSceneImage(index: number, role: "background" | "layer") {
    if (!project || !(isImage(project.assets[index]) || isVideo(project.assets[index]))) return;
    const asset = project.assets[index];
    // Placement only (lib/asset-filing): the chosen asset stands on
    // the overlay (and is filed, if it was not already); the previous
    // background leaves the overlay but stays filed on its shelf —
    // switching the backdrop never un-files anything.
    const assets = project.assets.map((item, i) => i === index
      ? { ...item, inProject: true, inOverlayBuild: true, role }
      : role === "background" && assetPlaced(item) && item.role === "background"
        ? { ...item, inOverlayBuild: false }
        : item);
    persist({ ...project, assets, updatedAt: "just now" });
    setPreviewMode("overlay");
    setAssetStatus(role === "background" ? asset.name + " is the draft background. The previous background stays saved in your project." : asset.name + " is an image layer over your draft background. Use Edit / Crop to adjust its position, size and appearance.");
  }

  function toggleAssetInProject(index: number) {
    if (!project) return;
    const asset = project.assets[index];
    // Despite the legacy name, this is the overlay toggle ("Add to
    // overlay" / "Remove from overlay"): it moves PLACEMENT only.
    // Filing (inProject) is never changed here — adding also files
    // the asset, removing never un-files it (lib/asset-filing).
    const adding = !assetPlaced(asset);
    const role: ProjectAsset["role"] = isImage(asset) ? (project.assets.some(a => assetPlaced(a) && a.role === "background") ? "layer" : "background") : isVideo(asset) ? "video" : "audio";
    const nextAssets = project.assets.map((item, i) => i === index ? (adding ? { ...item, inProject: true, inOverlayBuild: true, role } : { ...item, inOverlayBuild: false }) : item);
    persist({ ...project, assets: nextAssets, updatedAt: "just now" });
    setPreviewMode("overlay");
    setAssetStatus(adding ? asset.name + " added to the draft overlay." : asset.name + " removed from the draft overlay.");
  }

  function useImageAsBlankBoardBackground(index: number) {
    if (!project) return;
    const asset = project.assets[index];
    if (!asset || !(isImage(asset)||isVideo(asset))) return;
    const blankBoard = (project.gameTools || []).find(tool => tool.type === "blank-board" && tool.enabled);
    if (!blankBoard) { setAssetStatus("Add a Blank Board first, then choose its background image."); return; }
    const assetKey = asset.storageKey || asset.name;
    const nextAssets = project.assets.map((item, i) => i === index ? { ...item, inProject: true, role: "background" as const } : item);
    const currentKeys = Array.isArray(blankBoard.config?.backgroundAssetKeys) ? blankBoard.config.backgroundAssetKeys.map(String) : [];
    const backgroundAssetKeys = Array.from(new Set([...currentKeys, assetKey]));
    const nextTools = (project.gameTools || []).map(tool => tool.id === blankBoard.id
      ? { ...tool, config: { ...(tool.config || {}), backgroundAssetKey: assetKey, backgroundAssetKeys } }
      : tool);
    persist({ ...project, assets: nextAssets, gameTools: nextTools, updatedAt:"just now" });
    setPreviewMode("overlay");
    setAssetStatus(`${asset.name} is now the Blank Board background.`);
  }

  function saveAssetEdits(index: number, nextAsset: ProjectAsset) {
    if (!project) return;
    const nextAssets = project.assets.map((asset, assetIndex) => assetIndex === index ? nextAsset : asset);
    persist({ ...project, assets: nextAssets, updatedAt: "just now" });
  }

  function makeVariation(asset: ProjectAsset) {
    const generation = asset.generation;
    if (!generation) return;
    const type = generation.type as GeneratorType;
    // No generator form anymore (Piece 2, Half B): a variation re-runs the
    // saved prompt and settings through the same queued generation path
    // Jewel's executor uses. To vary it differently, ask Jewel.
    const options: GenerateOptions = {
      ...(generation.aspectRatio ? { aspectRatio: generation.aspectRatio } : {}),
      ...(generation.durationSeconds ? { durationSeconds: generation.durationSeconds } : {}),
      ...(generation.lyrics ? { lyrics: generation.lyrics } : {}),
      ...(generation.instrumental ? { instrumental: true } : {}),
      ...(generation.voice ? { voice: generation.voice } : {}),
      ...(typeof generation.stability === "number" ? { stability: generation.stability } : {}),
      ...(generation.sourceKey ? { sourceKey: generation.sourceKey } : {}),
    };
    setAssetStatus(`Making a variation of ${asset.name} with its original prompt and settings…`);
    void queueOrGenerate(type, generation.prompt, options);
  }

  function renameProjectAsset(index: number, name: string) {
    const current = projectRef.current || project;
    const trimmed = name.trim();
    if (!current || !trimmed) return;
    persist({ ...current, assets: current.assets.map((item, i) => i === index ? { ...item, name: trimmed } : item), updatedAt: "just now" });
  }

  async function saveAssetAsNew(nextAsset: ProjectAsset): Promise<string> {
    try {
      return await saveAssetAsNewImpl(nextAsset);
    } catch (error) {
      // Never leave a stale "Rendering…" / "Preparing…" status behind after
      // a failed save: the status line must say what actually happened.
      setAssetStatus(error instanceof Error ? error.message : "The edited copy could not be saved.");
      throw error;
    }
  }

  async function saveAssetAsNewImpl(nextAsset: ProjectAsset): Promise<string> {
    if (!project || !nextAsset.url) throw new Error("The media source is unavailable.");
    // Every copy saved through here is an edited copy of its source,
    // and it takes the next name in the source's edit line — "Name
    // (edit 1)", "Name (edit 2)" — computed from the BASE name by
    // lib/asset-filing, so the suffix continues the line instead of
    // stacking ("-edited" on "-edited" on "-edited" is the
    // compounding this replaces). The copy files ITSELF into the
    // project with its source's role (fileEditedCopy, lib/asset-filing)
    // — even when the source was never filed — and it is not placed:
    // a copy stands on its source's shelf, never on the overlay,
    // until a placement action puts it there. And it carries its
    // source's text layer (textOverlay) when it has one: the
    // lettering is a spec rendered over the art, not part of the
    // pixels, so an edited backdrop keeps its sign — with whatever
    // font/colors the media editor's Text section set on the copy.
    const copyName = nextEditName(project.assets.map(a => a.name), nextAsset.name);
    const origin = project.id;
    const checkCopyScope = () => { if (!workspaceMounted.current || projectRef.current?.id !== origin || activeProjectId.current !== params.id) throw new Error("Return to the original project to finish this copy. No other project was changed."); };
    if (!nextAsset.edits) {
      const stored=await storeGeneratedAsset(project.id,{name:copyName,type:nextAsset.type,url:nextAsset.url});
      checkCopyScope();
      const latest=projectRef.current || project;
      persist({...latest,assets:[...latest.assets,fileEditedCopy({...stored,...(nextAsset.textOverlay ? { textOverlay: nextAsset.textOverlay } : {})}, nextAsset)],updatedAt:"just now"});
      setAssetStatus(copyName+" saved as a new asset.");
      return copyName;
    }
    const renderUrl=nextAsset.storageKey?.startsWith("projects/") ? `/api/assets/content?key=${encodeURIComponent(nextAsset.storageKey)}` : nextAsset.url;
    if (isVideo(nextAsset)) {
      const start=Math.max(0,nextAsset.edits?.trimStart||0);
      const source=document.createElement("video");
      source.crossOrigin="anonymous"; source.preload="auto"; source.src=renderUrl;
      setAssetStatus("Preparing trimmed video…");
      await new Promise<void>((resolve,reject)=>{const timeout=window.setTimeout(()=>reject(new Error("Video loading timed out.")),30000);source.onloadedmetadata=()=>{window.clearTimeout(timeout);resolve();};source.onerror=()=>{window.clearTimeout(timeout);reject(new Error("Could not load video for trimming."));};});
      const end=Math.min(nextAsset.edits?.trimEnd||source.duration,source.duration);
      if(!Number.isFinite(end)||end<=start+.05) throw new Error("Choose a valid video trim range.");
      const capture=(source as HTMLVideoElement & {captureStream?:()=>MediaStream}).captureStream;
      if(!capture||typeof MediaRecorder==="undefined") throw new Error("Video trimming requires a browser with MediaRecorder support.");
      await new Promise<void>((resolve,reject)=>{if(Math.abs(source.currentTime-start)<.05)return resolve();const timeout=window.setTimeout(()=>reject(new Error("Video seeking timed out.")),30000);source.onseeked=()=>{window.clearTimeout(timeout);resolve();};source.currentTime=start;});
      setAssetStatus("Video trim is ready. Click Start video trim to begin rendering with audio.");
      await new Promise<void>((resolve, reject) => {
        let clicked = false;
        const timeout = window.setTimeout(() => { setMediaPlayback(null); reject(new Error("Video trim was not started within five minutes. Your original is unchanged.")); }, 300000);
        setMediaPlayback({ start: () => {
          if (clicked) return;
          clicked = true;
          window.clearTimeout(timeout);
          source.play().then(resolve, reject);
          setMediaPlayback(null);
        }});
      });
      const stream=capture.call(source);
      const preferred=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t))||"";
      const recorder=new MediaRecorder(stream,preferred?{mimeType:preferred}:undefined);
      const chunks:BlobPart[]=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      const finished=new Promise<Blob>((resolve,reject)=>{recorder.onerror=()=>reject(new Error("Video trim recording failed."));recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||"video/webm"}));});
      recorder.start(250);
      setAssetStatus(`Trimming video from ${start.toFixed(1)}s to ${end.toFixed(1)}s…`);
      let blob: Blob;
      try {
        await Promise.race([
          new Promise<void>((resolve,reject)=>{
            const timeout=window.setTimeout(()=>reject(new Error("Video rendering stalled.")),Math.min(36000000,Math.max(30000,(end-start)*2000+15000)));
            const watch=()=>{try { checkCopyScope(); } catch(error) {window.clearTimeout(timeout);reject(error);return;}
              if(source.currentTime>=end||source.ended){window.clearTimeout(timeout);source.pause();resolve();return;}requestAnimationFrame(watch);};watch();
          }),
          finished.then(()=>{throw new Error("Video recording stopped before the trim finished.");}),
        ]);
        recorder.stop(); blob=await finished;
      } finally {
        source.pause(); if(recorder.state!=="inactive")recorder.stop(); stream.getTracks().forEach(track=>track.stop());
      }
      const file=new File([blob],copyName+".webm",{type:blob.type||"video/webm"});
      checkCopyScope();
      const stored=await storeUploadedAsset(project.id,file);
      checkCopyScope();
      const latest=projectRef.current || project;
      persist({...latest,assets:[...latest.assets,fileEditedCopy({...stored,name:copyName,edits:undefined,...(nextAsset.textOverlay ? { textOverlay: nextAsset.textOverlay } : {})}, nextAsset)],updatedAt:"just now"});
      setAssetStatus(copyName+" saved as a new permanent video asset.");
      return copyName;
    }
    if (isAudio(nextAsset)) {
      setAssetStatus("Trimming audio…");
      const blob = await trimAudioToWav(renderUrl, Math.max(0, nextAsset.edits?.trimStart || 0), nextAsset.edits?.trimEnd || 0);
      const file = new File([blob], copyName + ".wav", { type: "audio/wav" });
      checkCopyScope();
      const stored = await storeUploadedAsset(project.id, file);
      checkCopyScope();
      const latest = projectRef.current || project;
      persist({ ...latest, assets: [...latest.assets, fileEditedCopy({ ...stored, name: copyName, edits: undefined, ...(nextAsset.textOverlay ? { textOverlay: nextAsset.textOverlay } : {}) }, nextAsset)], updatedAt: "just now" });
      setAssetStatus(copyName + " saved as a new permanent audio asset.");
      return copyName;
    }
    setAssetStatus("Rendering edited image…");
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = renderUrl;
    await new Promise<void>((resolve, reject) => { const timeout=window.setTimeout(()=>reject(new Error("Image loading timed out.")),30000);image.onload = () => {window.clearTimeout(timeout);resolve();}; image.onerror = () => {window.clearTimeout(timeout);reject(new Error("Could not load image for editing."));}; });
    const e = nextAsset.edits || {};
    const {width:w,height:h,drawWidth,drawHeight} = imageLayout(image.naturalWidth,image.naturalHeight,e);
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Image renderer is unavailable.");
    ctx.clearRect(0,0,w,h); ctx.globalAlpha = e.opacity ?? 1;
    ctx.filter = `brightness(${e.brightness ?? 100}%) contrast(${e.contrast ?? 100}%) saturate(${e.saturation ?? 100}%) blur(${e.blur ?? 0}px)`;
    ctx.translate(w/2 + (e.offsetX || 0), h/2 + (e.offsetY || 0));
    ctx.rotate((e.rotation || 0) * Math.PI / 180);
    ctx.scale((e.flipX ? -1 : 1) * (e.zoom || 1), (e.flipY ? -1 : 1) * (e.zoom || 1));
    ctx.drawImage(image,-drawWidth/2,-drawHeight/2,drawWidth,drawHeight);
    const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Could not render edited image.")),"image/png",.95));
    const file = new File([blob], copyName + ".png", { type:"image/png" });
    checkCopyScope();
    const stored = await storeUploadedAsset(project.id,file);
    checkCopyScope();
    const latest = projectRef.current || project;
    persist({ ...latest, assets:[...latest.assets,fileEditedCopy({...stored,name:copyName,...(nextAsset.textOverlay ? { textOverlay: nextAsset.textOverlay } : {})}, nextAsset)], updatedAt:"just now" });
    setAssetStatus(copyName + " saved as a new permanent asset.");
    return copyName;
  }

  function saveAssetPools(assetPools: NonNullable<Project["assetPools"]>) {
    const current = projectRef.current || project;
    if (current) persist({ ...current, assetPools, updatedAt: "just now" });
  }

  const BUSY_NOTICE = "Another task is already running. Wait for it to finish.";
  async function runAssistantTask(text: string, supportHistory?: SupportTurn[], progress?: (text: string) => void): Promise<SupportTaskResult> {
    const current = projectRef.current;
    if (!current || !text.trim()) return { reply: "Open your editable project first.", status: "failed" };
    if (taskRunning.current || assetBusy || triviaListBusy) {
      persist({ ...current, messages: [...(current.messages || []), { role: "user" as const, text }, { role: "assistant" as const, text: BUSY_NOTICE }] });
      return { reply: BUSY_NOTICE, status: "failed" };
    }
    const originId = current.id;
    const originRoute = activeProjectId.current;
    const guard = () => { if (!workspaceMounted.current || activeProjectId.current !== originRoute || projectRef.current?.id !== originId) throw new Error("The project changed while this task was running. Return to the original project to review it."); };
    taskRunning.current = true;
    suppressHistory.current = true;
    taskSaveError.current = "";
    taskProgress.current = progress || null;
    const project = current;
    const taskHistory = supportHistory?.map(({role,text}) => ({role,text})) || [...project.messages, {role: "user" as const,text}].slice(-30);
    let outcome: SupportTaskResult = {reply: "The task did not complete.", status: "failed"};
    // Truth tracking for the failure reply below: the catch may only say
    // finished steps were kept when this task actually saved some. A failed
    // attempt that saved nothing must say so plainly.
    let savedStepsThisTask = 0;
    let draftChangedThisTask = false;
    const updated: Project = { ...project, updatedAt: "just now", messages: [...project.messages, { role: "user", text }] };
    // Workflow spine: remember where the project stood before this turn.
    // When the turn ends, any step that became complete is checked off in
    // Jewel's voice (the computed checkLine, recorded so it is spoken once)
    // — the evaluator decides, never her reply text — and a validated
    // navigate directive from her response is honored.
    const progressBefore = evaluateWorkflow(project);
    let jewelNavigate: JewelNavigate | null = null;
    const surfaceJewelCheckoffs = () => {
      const run = async () => {
        // Check-offs are verified against the SAVED document, never
        // the in-memory draft alone: wait for this turn's saves to
        // drain through the guarded queue, then evaluate against the
        // project as last written to the server — a fresh re-read of
        // it, falling back to the exact object last passed to the
        // save. A check is spoken only for evidence that actually
        // survived to the server.
        await saveQueue.current;
        let saved: Project | null = null;
        try { saved = await loadProjectFromServer(originId); } catch { saved = null; }
        const basis = saved && saved.id === originId ? saved
          : lastSavedProject.current && lastSavedProject.current.id === originId ? lastSavedProject.current
          : null;
        const current = projectRef.current;
        if (!basis || !current || current.id !== originId || !workspaceMounted.current || activeProjectId.current !== originRoute) return;
        const issued = basis.workflowProgress?.issuedChecks || [];
        const fresh = newlyCompletedSteps(progressBefore, evaluateWorkflow(basis))
          .filter(step => {
            // A previously issued check settles a step only while its
            // evidence stands: issued on the saved record AND complete
            // in the saved evaluation AND already complete when this
            // turn began. A check whose evidence has vanished is
            // history, not a settled check — when the evidence
            // genuinely returns (the step newly completes again), the
            // check is spoken again. The record itself is kept intact
            // below; only its power to settle a step is revalidated.
            const key = workflowStepKey(step.stageId, step.stepId);
            if (!issued.includes(key)) return true;
            const beforeStep = progressBefore.stages.find(stage => stage.id === step.stageId)?.steps.find(candidate => candidate.id === step.stepId);
            return beforeStep?.complete !== true;
          });
        if (!fresh.length) return;
        const recorded = current.workflowProgress?.issuedChecks || [];
        persist({
          ...current,
          messages: [...current.messages, ...fresh.map(step => ({ role: "assistant" as const, text: `✓ Checked off — ${step.checkLine}` }))],
          workflowProgress: { ...current.workflowProgress, issuedChecks: [...recorded, ...fresh.map(step => workflowStepKey(step.stageId, step.stepId)).filter(key => !recorded.includes(key))] },
        }, { keepAiUndo: true });
      };
      // Surfacing runs one evaluation at a time, in turn order, so a
      // slow verification can never race the next turn's own surfacing.
      checkoffChain.current = checkoffChain.current.then(run).catch(() => undefined);
    };
    setBuilding(true);
    progress?.("Preparing the requested draft task…");
    const complete = (reply: string, changed = true, status: SupportTaskResult["status"] = "complete") => {
      surfaceJewelCheckoffs();
      if (status !== "failed" && jewelNavigate) honorJewelNavigate(jewelNavigate);
      outcome = { reply, changed, status }; return outcome;
    };
    try {
      const backgroundVisual = wantsBackgroundMatch(text) ? await backgroundContext(project, hydrateAsset) : undefined;
      guard();
      const context = { ...updated, messages:undefined, assets: updated.assets.map(({ url, ...asset }) => asset), publishedSnapshot: undefined };
      const response = await fetch("/api/jewel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "draft-edit", request: text, backgroundVisual, history: taskHistory, project: context, selectedImageKey: videoReferenceKey || (selectedAssetKey && project.assets.some(a => (a.storageKey || a.name) === selectedAssetKey && isImage(a)) ? selectedAssetKey : null), selectedAssetKey: selectedAssetKey || videoReferenceKey || null, workspaceStage: workflowStep===1?"build":"workshop", selectedItem:buildSelection }) });
      let data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI editing is unavailable right now.");
      if(data.action?.type==='search'){
        const search=await fetch('/api/web-search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:data.action.query})});
        const evidence=await search.json();if(!search.ok)throw new Error(evidence.error||'Web search is unavailable. No pool was created.');
        if(!evidence.results?.length)throw new Error('No search results were found. Try a more specific topic.');
        const followup=await fetch('/api/jewel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'draft-edit',request:text,backgroundVisual,history:taskHistory,project:context,workspaceStage:workflowStep===1?'build':'workshop',selectedItem:buildSelection,selectedAssetKey:selectedAssetKey || videoReferenceKey || null,searchEvidence:evidence.results})});
        data=await followup.json();if(!followup.ok)throw new Error(data.error||'The search results could not be turned into a pool.');
        if(data.action?.type==='search')throw new Error('The search completed, but a pool could not be created from these results.');
        recordWorkflowFact({ researched: true });
      }
      if (data?.navigate) jewelNavigate = data.navigate as JewelNavigate;
      guard();
      progress?.("Applying the changes to your draft…");
      const baseProject={...(projectRef.current||updated),messages:updated.messages};
      const result = applyBuildChanges(baseProject, data.changes, { createArea: workflowStep !== 1 });
      const changeLines = result.applied ? detailedChangeLines(baseProject, result.project) : [];
      const steps = Array.isArray(data.manualSteps) ? data.manualSteps.filter((step: unknown) => typeof step === "string") : [];
      const unapplied = Object.keys(data.changes || {}).length > 0 && !result.applied && !data.action;
      const affectedControls=result.project.controls.filter(control=>{const existing=baseProject.controls.find(item=>item.id===control.id);return !existing||JSON.stringify(existing)!==JSON.stringify(control);});
      const sequenceSummary = affectedControls.filter(control=>control.action==="sequence").map(control=>`${control.label}: ${(control.chain||[]).map(step=>{const target=result.project.controls.find(c=>c.id===step.refId);return `${step.timing.mode==="delay"&&Number(step.timing.seconds)>0?`wait ${step.timing.seconds}s, then `:""}${target?.label||step.label}`;}).join(" → ")}. Saved as a draft button; it has not been run.`).join("\n");
      const changedTools=result.project.gameTools.filter(tool=>JSON.stringify(tool)!==JSON.stringify(baseProject.gameTools.find(t=>t.id===tool.id)));
      const toolSummary=changedTools.length?`Updated draft tools: ${changedTools.map(tool=>tool.name).join(", ")}.`:"";
      const visibleAffectedControls=affectedControls.filter(control=>!control.sequenceOnly);
      const controlsSummary=visibleAffectedControls.length?`Updated draft dashboard ${visibleAffectedControls.length===1?"button":"buttons"}: ${visibleAffectedControls.map(control=>control.label).join(", ")}. You can review them in Set the Stage and try them in Test.`:"";
      const reply = [unapplied ? "I could not apply the requested changes. Your draft has not been changed." : result.warnings.length&&result.applied?"I applied part of your request, but could not complete every change. The remaining issues are listed below.": data.reply || (result.applied ? "I updated the draft." : "I could not apply that change."), changeLines.length ? `What changed:\n${changeLines.map(line => `• ${line}`).join("\n")}` : "", controlsSummary, toolSummary, sequenceSummary, result.warnings.length?result.warnings.join("\n"):"", steps.length ? `How to do it manually:\n${steps.map((step: string, i: number) => `${i + 1}. ${step}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
      if (data.action) {
        // Commit independently valid requested edits before asynchronous media/trivia work.
        // Helpers then start from the same current project and failures keep completed work.
        if (result.applied) { persist(result.project); draftChangedThisTask = true; }
        if (result.applied) {
          // Plinko boards this change created — or restyled — get
          // their own artwork (lib/plinko-art), generated now that
          // the change is committed; the action below then works from
          // the project that carries it. A generation failure leaves
          // the shipped artwork in place and surfaces through the
          // generation status line, as media failures do.
          const artTargets = plinkoArtTargets(baseProject, result.project);
          if (artTargets.length) {
            await generatePlinkoBoardArt(artTargets, progress);
            guard();
            if (projectRef.current) result.project = projectRef.current;
          }
          // Chance tools this change created — or restyled — get
          // their own artwork the same way (lib/chance-art).
          const chanceTargets = chanceArtTargets(baseProject, result.project);
          if (chanceTargets.length) {
            await generateChanceArt(chanceTargets, progress);
            guard();
            if (projectRef.current) result.project = projectRef.current;
          }
          // Wheels this change created — or restyled, or whose face
          // failed last time — get their own face artwork the same
          // way (lib/chance-art).
          const faceTargets = wheelFaceArtTargets(baseProject, result.project);
          if (faceTargets.length) {
            await generateWheelFaceArt(faceTargets, progress);
            guard();
            if (projectRef.current) result.project = projectRef.current;
          }
        }
        const action = data.action;
        if (action.type === "trivia") {
          const generated = await generateTriviaList({count:action.count,categories:action.categories,baseProject:result.project});
          guard();
          if (!generated) throw new Error("Trivia generation is already running.");
          persist({...generated.project,messages:[...updated.messages,{role:"assistant",text:generated.summary}]});
          setAiUndo(baseProject);
          return complete(generated.summary);
        }
        if (action.type === "tool") {
          const info = [...BOARD_LIBRARY,...TOOL_LIBRARY].find(t=>t.type===action.toolType);
          if (!info) throw new Error("That tool template is unavailable.");
          const toolConfig: Record<string, unknown> = {...toolDefaults(action.toolType),...action.config};
          // A Plinko board Jewel creates carries the creator's own slot
          // labels: dollar signs are stripped (absolute rule) and the
          // stock defaults are never padded in (Jessica, 2026-11-15).
          // The list is otherwise kept exactly as supplied — partial
          // boards are legitimate (the standing-tools guard pins them),
          // so the exactly-9 instruction lives in the Jewel prompt, not
          // in a refusal here. Absent slots keep the defaults.
          if (action.toolType === "plinko" && action.config?.slots !== undefined) {
            toolConfig.slots = cleanPlinkoSlots(action.config.slots);
          }
          // A Bank Jewel creates: numeric config is coerced and clamped
          // to sane ranges, the same sanitizer treatment as creation
          // through changes.newTools.
          if (action.toolType === "bank") {
            toolConfig.roundSeconds = clampBankRoundSeconds(toolConfig.roundSeconds);
            toolConfig.pressValue = clampBankPressValue(toolConfig.pressValue);
          }
          // The radio music tools Jewel creates (Jessica, 2026-11-23):
          // a Sound Board's pads are cleaned pad by pad and a DJ
          // Deck's track/pool lists and crossfade are sanitized, the
          // same treatment as creation through changes.newTools.
          if (action.toolType === "sound-board") {
            toolConfig.pads = cleanSoundPads(action.config?.pads);
            if (typeof toolConfig.title === "string") toolConfig.title = cleanLabelText(toolConfig.title);
          }
          if (action.toolType === "dj-deck") {
            toolConfig.tracks = cleanDeckKeyList(action.config?.tracks);
            toolConfig.poolIds = cleanDeckKeyList(action.config?.poolIds);
            toolConfig.crossfadeSeconds = clampDjCrossfadeSeconds(toolConfig.crossfadeSeconds);
            if (typeof toolConfig.title === "string") toolConfig.title = cleanLabelText(toolConfig.title);
          }
          // The other chance games Jewel creates carry the creator's
          // own labels, exactly as through changes.newTools (Jessica,
          // 2026-11-15): dollar signs stripped from wheel segments,
          // Higher or Lower card labels, Cliffhanger item labels, and
          // the tool's title — the stock defaults are never padded
          // into a supplied list.
          if (action.toolType === "wheel" && action.config?.segments !== undefined) {
            toolConfig.segments = cleanWheelSegments(action.config.segments);
          }
          if (action.toolType === "higher-lower" && action.config?.cards !== undefined) {
            toolConfig.cards = cleanHigherLowerCards(action.config.cards);
          }
          if (action.toolType === "cliffhanger" && action.config?.items !== undefined) {
            toolConfig.items = cleanCliffhangerItems(action.config.items);
          }
          if (["wheel", "dice", "higher-lower", "cliffhanger"].includes(action.toolType) && typeof toolConfig.title === "string") {
            toolConfig.title = cleanLabelText(toolConfig.title);
          }
          const tool: GameTool = {id:crypto.randomUUID(),type:action.toolType as GameToolType,name:action.name || info.name,enabled:true,inToolbox:action.toolType!=="blank-board",config:toolConfig};
          let next:Project={...result.project,gameTools:[...(result.project.gameTools||[]),tool]};
          if(workflowStep===1)next=addCreationControl(next,'tool',tool.id).project;
          persist(next);
          // A Plinko board Jewel creates gets its OWN artwork,
          // generated from the creator's style words (lib/plinko-art)
          // now that the board itself is saved. On failure the board
          // keeps the shipped artwork and the reply says so plainly —
          // custom artwork is never claimed when it did not happen.
          let artNote = "";
          if (action.toolType === "plinko") {
            const art = await generatePlinkoBoardArt([tool], progress);
            guard();
            artNote = art.succeeded.length
              ? " Its own board artwork was generated from your description and saved with it."
              : " It is showing the standard board artwork for now — its own artwork could not be generated this time. Ask Jewel to restyle the board to try again.";
          } else if (isChanceArtType(action.toolType)) {
            // A chance tool Jewel creates gets its OWN artwork,
            // generated from the creator's style words (lib/chance-art)
            // now that the tool itself is saved. On failure the tool
            // keeps its standard design and the reply says so plainly —
            // custom artwork is never claimed when it did not happen.
            // A wheel gets its FACE first: a wheel with no face
            // artwork is not a finished tool, so a face failure is
            // told plainly as unfinished — never as the standard
            // design, which for a wheel does not exist.
            if (action.toolType === "wheel") {
              const face = await generateWheelFaceArt([tool], progress);
              guard();
              const art = await generateChanceArt([tool], progress);
              guard();
              artNote = (face.succeeded.length
                ? " Its own wheel-face artwork was generated from your description and saved with it."
                : " Its own wheel-face artwork could not be generated this time, so the wheel is showing the shipped wheel face for now and is not finished — ask Jewel to try generating the wheel face again.")
                + (art.succeeded.length
                ? " Its own backboard artwork was generated from your description and saved with it."
                : " Its backboard artwork could not be generated this time, so its panel is showing the standard dark design for now. Ask Jewel to restyle it to try again.");
            } else {
              const art = await generateChanceArt([tool], progress);
              guard();
              artNote = art.succeeded.length
                ? " Its own artwork was generated from your description and saved with it."
                : ` It is showing ${CHANCE_ART_FALLBACK_DESIGN[action.toolType as keyof typeof CHANCE_ART_FALLBACK_DESIGN] || "the standard design"} for now — its own artwork could not be generated this time. Ask Jewel to restyle it to try again.`;
            }
          }
          persist({...(projectRef.current || next),messages:[...updated.messages,{role:"assistant",text:tool.name+(workflowStep===1?" is connected in your draft. Try its controls in Test.":" is saved in Imagine and Create. Customize its entries and appearance, then add it in Set the Stage.")+artNote} ]});
          setAiUndo(baseProject);
          return complete(tool.name + " was created in your draft." + artNote + " Its live version has not changed.");
        }
        if (action.type === "board-regenerate") {
          // The board's own Regenerate/Refresh buttons, run through Jewel:
          // the identical page function, so the request, the saved result,
          // and the status messages are exactly what the buttons produce.
          if (triviaBusy) throw new Error("The trivia board is already regenerating. Give it a moment, then ask again.");
          setAiUndo(baseProject);
          await regenerateTrivia(action.mode === "source" ? "source" : "generate", action.category || undefined);
          guard();
          return complete(data.reply || (action.category ? `${action.category} was regenerated with fresh sourced questions.` : "Your trivia board was refreshed with fresh sourced questions."));
        }
        if (action.type === "edit-video" || action.type === "render-copy") {
          const checked = checkedAssistantMediaAction(action, baseProject.assets);
          if (!checked) throw new Error("That media operation could not be validated.");
          const source = baseProject.assets.find(asset => (asset.storageKey || asset.name) === checked.sourceKey);
          if (!source) throw new Error("Choose the saved asset you want to edit.");
          const hydrated = await hydrateAsset(source);
          guard();
          if (checked.type === "edit-video") {
            // Jewel layers a multi-change video edit into sequential
            // single-change edits, each aimed at the newest saved copy (see
            // lib/edit-layer-chain.ts). Layer 1 is this turn's action; after
            // each layer saves, an editResult turn lets Jewel issue the next
            // layer or close with her summary. A one-layer edit completes
            // exactly as it did before layering existed.
            const runLayer = async (layerAction: EditVideoAction, layerNumber: number): Promise<EditLayerOutcome> => {
              const layerSource = layerNumber === 1 ? source : (projectRef.current || baseProject).assets.find(asset => (asset.storageKey || asset.name) === layerAction.sourceKey);
              if (!layerSource) throw new Error("Choose the saved asset you want to edit.");
              const layerHydrated = layerNumber === 1 ? hydrated : await hydrateAsset(layerSource);
              guard();
              progress?.(layerNumber === 1 ? "Editing the selected video. Waiting for a real result…" : `Step ${layerNumber}: editing the next layer of your video…`);
              const response = await fetch("/api/edit-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: layerAction.prompt, videoUrl: layerHydrated.url }) });
              const output = await response.json();
              if (!response.ok || !output.videoId) throw new Error(output.error || "Video editing returned no output.");
              guard();
              const editedUrl = await pollForEditedVideoUrl(String(output.videoId), String(output.model || "fal-ai/wan-vace-apps/video-edit"));
              guard();
              // The saved copy takes the next name in the source's
              // edit line ("Name (edit 1)", then "(edit 2)") from
              // saveAssetAsNew — never another "-edited" stacked onto
              // the previous copy's name, layer after layer.
              const resultName = await saveAssetAsNew({ ...layerHydrated, name: layerSource.name, type: "video/mp4", url: editedUrl, storageKey: undefined, edits: undefined });
              savedStepsThisTask += 1;
              const saved = [...(projectRef.current || baseProject).assets].reverse().find(asset => asset.name === resultName);
              return { resultKey: saved ? (saved.storageKey || saved.name) : resultName, resultName };
            };
            const askNext = async (completed: { action: EditVideoAction; outcome: EditLayerOutcome; layer: number }) => {
              try {
                const latestProject = projectRef.current || updated;
                const chainContext = { ...latestProject, messages: undefined, assets: latestProject.assets.map(({ url, ...asset }) => asset), publishedSnapshot: undefined };
                const turnResponse = await fetch("/api/jewel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "draft-edit", request: `Step ${completed.layer} of the video edit is finished and saved as "${completed.outcome.resultName}". Continue with the next step of my original request, or finish with a brief summary if every change is done.`, history: taskHistory, project: chainContext, selectedAssetKey: completed.outcome.resultKey, workspaceStage: workflowStep === 1 ? "build" : "workshop", selectedItem: buildSelection, editResult: { sourceKey: completed.action.sourceKey, prompt: completed.action.prompt, resultKey: completed.outcome.resultKey, resultName: completed.outcome.resultName, layer: completed.layer } }) });
                const turnData = await turnResponse.json().catch(() => null);
                if (!turnResponse.ok || !turnData) return null;
                if (turnData.action?.type !== "edit-video") return { action: null, reply: typeof turnData.reply === "string" ? turnData.reply : "" };
                let nextChecked: ReturnType<typeof checkedAssistantMediaAction> = null;
                try { nextChecked = checkedAssistantMediaAction(turnData.action, (projectRef.current || baseProject).assets); } catch { nextChecked = null; }
                if (!nextChecked || nextChecked.type !== "edit-video") return { action: null, reply: "" };
                return { action: nextChecked, reply: typeof turnData.reply === "string" ? turnData.reply : "" };
              } catch { return null; }
            };
            const chain = await runEditLayerChain(checked, { runLayer, askNext, onAnnounce: (line) => progress?.(line) });
            guard();
            const reply = chain.layers > 1
              ? chain.finalReply || `All ${chain.layers} steps are done — the finished video is saved in your draft assets as "${chain.finalName}". Your original and published live version are unchanged.`
              : "The edited copy is now in your draft assets. Your original and published live version are unchanged.";
            const latest = projectRef.current || baseProject;
            persist({ ...latest, messages: [...updated.messages, { role: "assistant", text: reply }] });
            setAiUndo(baseProject);
            return complete(reply);
          }
          progress?.("Rendering a new media copy. Your original stays unchanged…");
          await saveAssetAsNew({ ...hydrated, edits: checked.edits });
          savedStepsThisTask += 1;
          guard();
          const reply = "The edited copy is now in your draft assets. Your original and published live version are unchanged.";
          const latest = projectRef.current || baseProject;
          persist({ ...latest, messages: [...updated.messages, { role: "assistant", text: reply }] });
          setAiUndo(baseProject);
          return complete(reply);
        }
        if (!["image","video","voice","music","sfx"].includes(action.type) || !action.prompt?.trim()) throw new Error("That generation request could not be understood.");
        // A voice action whose sourceKey names a saved audio or video
        // clip is a voice-clone request — the clip is the reference, not
        // an image; every other action's sourceKey keeps the image rule
        // it has always had. (The page never reads the voice registry:
        // a clip reference is recognizable from the asset itself, and
        // the tool name passes through to the route untouched.) The
        // reference resolves through lib/voice-reference — the saved key
        // or full name exactly, or the short name a creator would
        // naturally use ("Voice 6" for the clip saved as "… — Voice 6")
        // when exactly one audio or video asset carries it — and
        // generateAsset hydrates the clip through that same resolution.
        const voiceReference = action.type === "voice" && action.sourceKey
          ? resolveVoiceReference(updated.assets, action.sourceKey)
          : undefined;
        const voiceClone = Boolean(voiceReference && (isAudio(voiceReference) || isVideo(voiceReference)));
        if (action.sourceKey && !voiceClone && !updated.assets.some(asset => (asset.storageKey || asset.name) === action.sourceKey && isImage(asset))) throw new Error("Please identify an existing image for that request.");
        if (voiceClone && !(action as any).referenceText) {
          persist({ ...(projectRef.current || updated), messages: [...updated.messages, { role: "assistant", text: "What are the exact words spoken in that clip? I need them word for word to copy its voice." }] });
          return complete("What are the exact words spoken in that clip? I need them word for word to copy its voice.", false, "clarification");
        }
        if (action.type === "voice" && !action.voice && !voiceClone) {
          persist({ ...(projectRef.current || updated), messages: [...updated.messages, { role: "assistant", text: "What kind of voice would you like—female or male?" }] });
          return complete("What kind of voice would you like—female or male?", false, "clarification");
        }
        progress?.(`Creating your ${action.type}…`);
        const working = { ...(projectRef.current || result.project), messages: [...updated.messages, { role: "assistant" as const, text: "Generating your requested " + action.type + "…" }] };
        persist(working);
        await saveQueue.current;
        let generationFailure = "";
        const attemptGeneration = async (mediaAction: typeof action) => {
          try {
            const attempt = await generateAsset(mediaAction.type as GeneratorType, mediaAction.prompt, { sourceKey: mediaAction.sourceKey, voice: mediaAction.voice, voiceTool: (mediaAction as any).voiceTool, referenceText: (mediaAction as any).referenceText, baseProject: working, durationSeconds: mediaAction.durationSeconds, lyrics: mediaAction.lyrics, aspectRatio: mediaAction.aspectRatio, stability: mediaAction.stability, instrumental: mediaAction.instrumental, forCaseItem: Boolean((mediaAction as any)?.ccssAttach || (mediaAction as any)?.characterAttach) });
            if (!attempt) throw new Error("Generation could not start. Check whether another generation is already running.");
            return attempt;
          } catch (generationError) {
            // The failure is captured so Jewel can decide the next step
            // exactly once (see below).
            generationFailure = generationError instanceof Error ? generationError.message : "The generation did not complete.";
            return null;
          }
        };
        let generated = await attemptGeneration(action);
        let successfulAction: any = action;
        let jewelRecovered = false;
        if (!generated) {
          // One automatic feedback turn: Jewel sees the failed generation and
          // either returns an adjusted action, prepares draft changes, or
          // explains in her own words. There is never a second feedback turn.
          let feedbackData: any = null;
          try {
            const feedbackResponse = await fetch("/api/jewel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "draft-edit", request: `The ${action.type} generation you asked for failed. Decide the next step.`, history: taskHistory, project: context, selectedImageKey: videoReferenceKey || (selectedAssetKey && project.assets.some(a => (a.storageKey || a.name) === selectedAssetKey && isImage(a)) ? selectedAssetKey : null), selectedAssetKey: selectedAssetKey || videoReferenceKey || null, workspaceStage: workflowStep === 1 ? "build" : "workshop", selectedItem: buildSelection, generationFeedback: { kind: action.type, prompt: action.prompt, error: generationFailure || "The generation did not complete." } }) });
            feedbackData = await feedbackResponse.json().catch(() => null);
            if (!feedbackResponse.ok) feedbackData = null;
          } catch { feedbackData = null; }
          if (feedbackData?.action && ["image", "video", "voice", "music", "sfx"].includes(feedbackData.action.type) && typeof feedbackData.action.prompt === "string" && feedbackData.action.prompt.trim()) {
            generated = await attemptGeneration(feedbackData.action);
            jewelRecovered = Boolean(generated);
            if (generated) successfulAction = feedbackData.action;
          }
          if (!generated && feedbackData) {
            guard();
            if (feedbackData.changes && Object.keys(feedbackData.changes).length) {
              const feedbackResult = applyBuildChanges(projectRef.current || updated, feedbackData.changes, { createArea: workflowStep !== 1 });
              if (feedbackResult.applied) {
                const feedbackReply = typeof feedbackData.reply === "string" && feedbackData.reply.trim() ? feedbackData.reply.trim() : "Jewel adjusted your draft instead.";
                persist({ ...feedbackResult.project, messages: [...updated.messages, { role: "assistant", text: feedbackReply }] });
                setAiUndo(baseProject);
                return complete(feedbackReply, true);
              }
            }
            const explanation = typeof feedbackData.reply === "string" && feedbackData.reply.trim() ? feedbackData.reply.trim() : "That generation could not be completed. Try describing it a little differently.";
            persist({ ...(projectRef.current || result.project), messages: [...updated.messages, { role: "assistant", text: explanation }] });
            return complete(explanation, false, "failed");
          }
          if (!generated) throw new Error(generationFailure || "Generation could not start. Check whether another generation is already running.");
        }
        if (!generated) throw new Error("Generation could not start. Check whether another generation is already running.");
        savedStepsThisTask += 1;
        guard();
        // City Crime Scene attachment: when Jewel's action named the case
        // item this media belongs to, write the saved asset's key onto that
        // item now that the asset exists (the route validated the target;
        // applyBuildChanges re-checks the case stays coherent). A failed
        // attachment never loses the media — it stays in the assets, and the
        // reply says plainly that it was not attached.
        let attachNote = "";
        const generatedAsset = generated;
        let finalProject = generatedAsset.project;
        const attach = (successfulAction as any)?.ccssAttach;
        if (attach && typeof attach === "object") {
          try {
            const beforeKeys = new Set((working.assets || []).map(a => a.storageKey || a.name));
            const stored = [...generatedAsset.project.assets].reverse().find(a => !beforeKeys.has(a.storageKey || a.name)) || generatedAsset.project.assets.find(a => a.name === generatedAsset.name);
            const assetKey = stored ? (stored.storageKey || stored.name) : "";
            if (!assetKey) throw new Error("stored asset identity missing");
            const attachResult = applyBuildChanges(generatedAsset.project, ccssMediaAttachPatch(attach, assetKey));
            if (attachResult.applied && !attachResult.warnings.length) { finalProject = { ...generatedAsset.project, gameTools: attachResult.project.gameTools }; attachNote = " It is attached to the case in your draft."; }
            else attachNote = " It was saved to your assets, but could not be attached to the case automatically — you can attach it from the City Crime Scene editor.";
          } catch { attachNote = " It was saved to your assets, but could not be attached to the case automatically — you can attach it from the City Crime Scene editor."; }
        }
        // Character Studio attachment (lib/characters): the finished
        // media becomes the character's portrait, voice, or a clip on
        // the character — filed in the Characters collection, never
        // placed on the overlay. Same truth-telling rule: the reply
        // claims the attachment only when it actually landed.
        const charAttach = (successfulAction as any)?.characterAttach;
        if (charAttach && typeof charAttach === "object") {
          try {
            const beforeKeys = new Set((working.assets || []).map(a => a.storageKey || a.name));
            const stored = [...finalProject.assets].reverse().find(a => !beforeKeys.has(a.storageKey || a.name)) || finalProject.assets.find(a => a.name === generatedAsset.name);
            const assetKey = stored ? (stored.storageKey || stored.name) : "";
            if (!assetKey) throw new Error("stored asset identity missing");
            const attachResult = applyBuildChanges(finalProject, characterAttachPatch(charAttach, assetKey));
            if (attachResult.applied && !attachResult.warnings.length) {
              finalProject = { ...finalProject, characters: attachResult.project.characters };
              attachNote = charAttach.profile
                ? " The character is filed in your Characters collection."
                : charAttach.field === "portrait"
                  ? " It is now the character's portrait in your Characters collection."
                  : charAttach.field === "voice"
                    ? " It is saved as the character's voice in your Characters collection."
                    : " It is saved on the character in your Characters collection.";
            } else attachNote = " It was saved to your assets, but could not be filed on the character automatically — ask Jewel to file it on the character.";
          } catch { attachNote = " It was saved to your assets, but could not be filed on the character automatically — ask Jewel to file it on the character."; }
        }
        const finished = generatedAsset.name + " is generated and saved in your assets for review." + attachNote + (jewelRecovered ? " Jewel adjusted the approach after the first attempt ran into trouble." : "");
        persist({ ...finalProject, messages: [...updated.messages, { role: "assistant", text: finished }] });
        setAiUndo(baseProject);
        complete(finished);
      } else {
        // Plinko boards this change created — or restyled — get their
        // own artwork (lib/plinko-art) before the reply is saved, so
        // the reply says truthfully whether it came through. The
        // change is persisted first because generation threads from
        // the current project.
        let finalProject = result.project;
        let finalReply = reply;
        if (result.applied) {
          const artTargets = plinkoArtTargets(baseProject, result.project);
          if (artTargets.length) {
            persist(result.project);
            const art = await generatePlinkoBoardArt(artTargets, progress);
            guard();
            finalProject = projectRef.current || result.project;
            const artNotes: string[] = [];
            if (art.succeeded.length) artNotes.push(`${art.succeeded.join(", ")} ${art.succeeded.length === 1 ? "has" : "have"} its own board artwork, generated from your description.`);
            if (art.failed.length) artNotes.push(`${art.failed.join(", ")} ${art.failed.length === 1 ? "is" : "are"} showing the standard board artwork for now — its own artwork could not be generated this time. Ask Jewel to restyle the board to try again.`);
            if (artNotes.length) finalReply = [reply, ...artNotes].filter(Boolean).join("\n\n");
          }
          // Chance tools this change created — or restyled — get
          // their own artwork the same way (lib/chance-art), with the
          // same truthful reply notes.
          const chanceTargets = chanceArtTargets(baseProject, finalProject);
          if (chanceTargets.length) {
            persist(finalProject);
            const art = await generateChanceArt(chanceTargets, progress);
            guard();
            finalProject = projectRef.current || finalProject;
            const artNotes: string[] = [];
            if (art.succeeded.length) artNotes.push(`${art.succeeded.join(", ")} ${art.succeeded.length === 1 ? "has" : "have"} its own artwork, generated from your description.`);
            const wheelBackboardFailed = art.failed.filter(n => chanceTargets.some(t => t.name === n && t.type === "wheel"));
            const otherFailed = art.failed.filter(n => !wheelBackboardFailed.includes(n));
            if (otherFailed.length) artNotes.push(`${otherFailed.join(", ")} ${otherFailed.length === 1 ? "is" : "are"} showing the standard design for now — its own artwork could not be generated this time. Ask Jewel to restyle it to try again.`);
            if (wheelBackboardFailed.length) artNotes.push(`${wheelBackboardFailed.join(", ")} ${wheelBackboardFailed.length === 1 ? "is" : "are"} showing the standard dark panel for now — its own backboard artwork could not be generated this time. Ask Jewel to restyle it to try again.`);
            if (artNotes.length) finalReply = [finalReply, ...artNotes].filter(Boolean).join("\n\n");
          }
          // Wheels this change created — or restyled, or whose face
          // failed last time — get their own face artwork the same
          // way, with the same truthful reply notes. A wheel whose
          // face could not be generated is not finished.
          const faceTargets = wheelFaceArtTargets(baseProject, finalProject);
          if (faceTargets.length) {
            persist(finalProject);
            const face = await generateWheelFaceArt(faceTargets, progress);
            guard();
            finalProject = projectRef.current || finalProject;
            const faceNotes: string[] = [];
            if (face.succeeded.length) faceNotes.push(`${face.succeeded.join(", ")} ${face.succeeded.length === 1 ? "has" : "have"} its own wheel-face artwork, generated from your description.`);
            if (face.failed.length) faceNotes.push(`${face.failed.join(", ")} ${face.failed.length === 1 ? "is" : "are"} not finished — its own wheel-face artwork could not be generated this time, so it is showing the shipped wheel face for now. Ask Jewel to try generating the wheel face again.`);
            if (faceNotes.length) finalReply = [finalReply, ...faceNotes].filter(Boolean).join("\n\n");
          }
        }
        persist({ ...finalProject, updatedAt: "just now", messages: [...updated.messages, { role: "assistant", text: finalReply }] });
        if(result.applied)setAiUndo(baseProject);
        complete(finalReply, Boolean(result.applied), unapplied ? "failed" : data.needsClarification === true ? "clarification" : "complete");
        if(workflowStep===1&&affectedControls.length){const focus=affectedControls.find(control=>control.action.startsWith('coin.cycle.'))||affectedControls.find(control=>control.action==='sequence')||affectedControls[0];setAiControlFocus({id:focus.id,request:Date.now()});}
      }
    } catch (error) {
      const failureNote = savedStepsThisTask > 0 || draftChangedThisTask
        ? " The steps that did finish are saved in your draft, and your originals are unchanged. Your live version has not been published."
        : " Nothing new was saved by this attempt, and your originals are unchanged. Your live version has not been published.";
      const reply = (error instanceof Error ? error.message : "The task could not complete.") + failureNote;
      if (workspaceMounted.current && activeProjectId.current === originRoute && projectRef.current?.id === originId) {
        const latest = projectRef.current;
        persist({ ...latest, messages: [...updated.messages, { role: "assistant", text: reply }] });
      }
      complete(reply, false, "failed");
    } finally {
      await saveQueue.current;
      if (taskSaveError.current) {
        outcome.reply += "\n\nThe server save failed. Your changes are still in this browser draft; use Save progress to retry before closing.";
        outcome.status = "failed";
      }
      taskRunning.current = false; taskProgress.current = null;
      suppressHistory.current = false;
      if (workspaceMounted.current) setBuilding(false);
    }
    return outcome;
  }
  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    const outcome = await runAssistantTask(text, undefined, (line) => { if (workspaceMounted.current) setJewelProgress(line); });
    if (workspaceMounted.current) setJewelProgress("");
    setDraft(outcome.reply === BUSY_NOTICE ? text : "");
  }
  async function undoAssistantEdit() {
    const latest = projectRef.current;
    if (!aiUndo || !latest || taskRunning.current) return "There is no AI draft edit available to undo right now.";
    const restored = { ...aiUndo, workflow: latest.workflow, publishedSnapshot: latest.publishedSnapshot, status: latest.status, messages: [...latest.messages, { role: "assistant" as const, text: "Undo requested for the last AI draft edit." }] };
    await saveQueue.current;
    if (!workspaceMounted.current || projectRef.current?.id !== latest.id) return "Return to the original project to undo its draft change.";
    projectRef.current = restored;
    setProject(restored);
    setAiUndo(null);
    setSaveStatus("Saving undo…");
    try {
      // The undo's save goes through the same guarded queue as every
      // other write, and this call confirms its outcome: a resolved
      // write landed — or a newer save of the restored lineage carries
      // it — while a rejection means the write itself failed.
      await enqueueSave(restored);
      setSaveStatus("Changes saved.");
      return "The last AI draft edit has been undone and saved. Your published game is unchanged. Generated media files remain in storage; no original was deleted.";
    } catch {
      setSaveStatus("Save failed. Use Save progress to retry.");
      return "Undo is applied in this browser draft, but the server save failed. Use Save progress to retry before closing. Your published game is unchanged.";
    }
  }

  function trigger(control: Project["controls"][number]) {
    if (!project) return;
    // Pressing a draft control to try it IS the rehearsal the workflow
    // model tracks (Set the Stage's "Rehearse your show" step).
    recordWorkflowFact({ rehearsed: true });
    // The Clip Card button (Jessica, 2026-12-20 15:56–16:03 CST): it
    // calls the staged clip card to the staging overlay — display
    // and play, then hide — driven by the LIVE card state, never
    // by a fixed chain position. The old chain played the Yippee
    // drop video instead of the card. The card appears full screen
    // over the background and stays up until the hide press; it
    // never hides on its own.
    if (project.id === YIPPEE_KI_YAY_PROJECT_ID && control.action === 'sequence' && !control.sequenceOnly && (control.label || '').trim().toLowerCase() === 'clip card') {
      const command = clipCardCycleCommand(youtubePreview, "US");
      if (!command) { setEventLog(v => ["Stage a clip on the Clip Card first.", ...v].slice(0, 4)); return; }
      setPreviewMode("overlay");
      const line = command.action === "display" ? "Clip Card displayed and playing on the overlay." : "Clip Card hidden from the overlay.";
      previewYoutube(command).then(() => setEventLog(v => [line, ...v].slice(0, 4))).catch(e => setEventLog(v => [e instanceof Error ? e.message : "Action failed", ...v].slice(0, 4)));
      return;
    }
    if (control.toolIds?.some(id=>project.gameTools.some(t=>t.id===id && t.type==="youtube" && t.enabled)) || project.gameTools.some(t=>t.type==="youtube" && t.enabled && control.action===`tool.${t.id}`)) {setYoutubeToolOpen(true);setSideBySideTesting(true);setPreviewMode("dashboard");setEventLog(v=>[control.label+" → opened private YouTube search",...v].slice(0,4));return;}
    // A sequence press reports its own outcome (Jessica, 2026-12-20):
    // the "action triggered" line is written only once the async
    // runSequence settles, and a failure surfaces its message in the
    // event log — a dead press no longer looks successful.
    if (control.action === 'sequence') {
      try {
        const settled = runtime.fire(control) as unknown as Promise<{ ok: boolean; message?: string }> | undefined;
        setPreviewMode("overlay");
        if (settled && typeof settled.then === 'function') {
          settled.then(res => {
            // A wheel spin inside the sequence hands its draw line to
            // wheelDrawNote during fire(); it is written here instead
            // of the generic line, and held in the status box until
            // the next spin.
            if (wheelDrawNote.current) { const line = wheelDrawNote.current; wheelDrawNote.current = null; setLastWheelDraw(line); setEventLog(v => [line, ...v].slice(0,4)); return; }
            setEventLog(v => [(res.ok ? control.label + " → action triggered" : (res.message || "Action failed")), ...v].slice(0,4));
          });
        } else {
          setEventLog(v => [control.label + " → action triggered", ...v].slice(0,4));
        }
      } catch(e) { setEventLog(v=>[e instanceof Error?e.message:"Action failed",...v].slice(0,4)); }
      return;
    }
    try{runtime.fire(control);}catch(e){setEventLog(v=>[e instanceof Error?e.message:"Action failed",...v].slice(0,4));return;} setPreviewMode("overlay");
    if (control.action === "wheel.spin") spinWheel();
    // A wheel spin writes its own line (Jessica, 2026-12-20): the
    // category the wheel landed on, and for a clip category the
    // drawn title — "Wheel → Movie Clip → Gladiator (2000)". The
    // runtime hands the line to wheelDrawNote during fire(); it is
    // written here instead of the generic line, so the host sees
    // what was drawn. Any other press keeps the generic line. The
    // line is held in the status box until the next spin.
    if (wheelDrawNote.current) { const line = wheelDrawNote.current; wheelDrawNote.current = null; setLastWheelDraw(line); setEventLog(v => [line, ...v].slice(0,4)); return; }
    setEventLog(v => [control.label + " → action triggered", ...v].slice(0,4));
  }
  async function publish() {
    if (!project || publishing) return;
    setPublishOutcome("");
    const issues=buildReadiness(project);if(issues.length){const outcome="Before publishing: "+issues.map(i=>i.message).join(" ");setAssetStatus(outcome);setPublishOutcome(outcome);return;}
    if (project.assets.some(asset => (assetPlaced(asset) || project.controls.some(c=>c.action===`background.show.${asset.storageKey||asset.name}`)) && asset.storageKey && !asset.storageKey.startsWith("projects/"))) {
      setAssetStatus("Publish needs cloud-stored assets. Re-upload any browser-only asset before publishing.");
      setPublishOutcome("Publish needs cloud-stored assets. Re-upload any browser-only asset before publishing.");
      return;
    }
    const { publishedSnapshot: _previous, cardPreviewStates:_previewCards, pendingVideos:_pendingVideos, ...draft } = project;
    const snapshot = { ...draft, gameTools:draft.gameTools.map(t=>({...t,inOverlayBuild:Boolean(t.inOverlayBuild)})), wheel:{...draft.wheel,spinning:false,visible:false}, compositions: (draft.compositions || []).filter(c => c.inProject), status: "Published" as const, updatedAt: "just now" };
    const next = { ...project, status: "Published" as const, publishedSnapshot: snapshot, updatedAt: "just now" };
    setPublishing(true);
    try {
      await saveQueue.current;
      // The publish write joins the same guarded queue as every other
      // save; if a newer save overtook it, the publish did not land and
      // must be attempted again rather than silently lost.
      const saved = await enqueueSave(next, { publish: true, hostKey });
      if (!saved) throw new Error("A newer save overtook this publish. Publish again so the live version matches this draft.");
      // The server returns the host key when it minted one or the
      // supplied one still matches. When it kept an existing key this
      // browser does not hold (hostKeyRetained), do NOT mint a fresh
      // one — that silently invalidates every dashboard link already
      // handed out (Jessica, 2026-12-22: the dashboard link must
      // always carry the current key when updates go through, so the
      // host's link never goes stale). The retained key stays valid;
      // this browser recovers it from the server's stored copy so the
      // link shown here is the current working one. A key changes
      // only through the explicit owner reset, never as a side effect
      // of publishing.
      if (saved.hostKey) {
        window.localStorage.setItem(`ttc-host-key-${next.id}`, saved.hostKey);
        setHostKey(saved.hostKey);
      } else if (!hostKey) {
        void fetchCurrentHostKey(next.id);
      }
      setProject(next);
      setAssetStatus("Approved preview published to the host dashboard and audience overlay.");
      setPublishOutcome("Approved preview published to the host dashboard and audience overlay.");
      setPublishNotice("Published — your experience is live. Your two URLs are shown above.");
    } catch (error) {
      const outcome = error instanceof Error ? `Publish failed: ${error.message}` : "Publish failed. Your draft is still available.";
      setAssetStatus(outcome);
      setPublishOutcome(outcome);
    } finally { setPublishing(false); }
  }
  function saveComposition(composition: AssetComposition) {
    if (!project) return;
    const latest = project;
    persist({ ...latest, compositions: [...(latest.compositions || []).filter(c => c.id !== composition.id), composition], updatedAt: "just now" });
    setShowAssetComposer(false);
    setEditingComposition(undefined);
    setAssetStatus(composition.name + " saved as a reusable Action Package.");
  }
  function deleteComposition(id: string) {
    if (!project) return;
    persist({ ...project, compositions: (project.compositions || []).filter(c => c.id !== id), controls: project.controls.filter(c => c.compositionId !== id), updatedAt: "just now" });
  }
  function toggleComposition(id: string) {
    if (!project) return;
    persist({ ...project, compositions: (project.compositions || []).map(c => c.id === id ? { ...c, inProject: !c.inProject } : c), updatedAt: "just now" });
  }
  function addCompositionControl(composition: AssetComposition) {
    if (!project) return;
    const label = window.prompt("Dashboard button label", `PLAY ${composition.name.toUpperCase()}`)?.trim();
    if (!label) return;
    const id = crypto.randomUUID();
    const control = { id, label, action: `composition.play.${composition.id}`, detail: `Play ${composition.name}`, compositionId: composition.id, overlayResult: { ...defaultOverlayResult } };
    persist({ ...project, controls: [...project.controls, control], updatedAt: "just now" });
    setSelectedControlId(id); setPreviewMode("dashboard");
  }
  function updateControl(id: string, change: Partial<Project["controls"][number]>) {
    if (!project) return;
    persist({ ...project, controls: project.controls.map(c => c.id === id ? { ...c, ...change } : c), updatedAt: "just now" });
  }
  function startPlacement(event: React.PointerEvent<HTMLDivElement>, control: Project["controls"][number], resize: boolean) {
    const stage = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!stage) return;
    const value = control.overlayResult || defaultOverlayResult;
    placementPointer.current = { id: control.id, clientX: event.clientX, clientY: event.clientY, x: value.x, y: value.y, width: value.width, height: value.height, resize, stageWidth: stage.width, stageHeight: stage.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function movePlacement(event: React.PointerEvent<HTMLDivElement>) {
    const drag = placementPointer.current;
    if (!drag) return;
    const dx = (event.clientX - drag.clientX) / drag.stageWidth * 100;
    const dy = (event.clientY - drag.clientY) / drag.stageHeight * 100;
    setDragPlacement({ id: drag.id, x: drag.x + (drag.resize ? 0 : dx), y: drag.y + (drag.resize ? 0 : dy), width: Math.max(5, drag.width + (drag.resize ? dx : 0)), height: Math.max(5, drag.height + (drag.resize ? dy : 0)) });
  }
  function endPlacement() {
    const drag = dragPlacement, pointer = placementPointer.current;
    placementPointer.current = null; setDragPlacement(null);
    if (!drag || !pointer || !project) return;
    const control = project.controls.find(c => c.id === drag.id);
    if (control) updateControl(control.id, { overlayResult: { ...(control.overlayResult || defaultOverlayResult), x: Math.max(0, Math.min(95, drag.x)), y: Math.max(0, Math.min(95, drag.y)), width: Math.min(100, drag.width), height: Math.min(100, drag.height) } });
  }
  async function beginBlank() { const p = { ...createProject("Create a new interactive TikTok LIVE experience"), controls: [] as Project["controls"] }; try { await saveProjectToServer(p); window.location.href = `/project/${p.id}`; } catch (error) { setAssetStatus(error instanceof Error ? error.message : "Project could not be created."); } }

  useSupportBridge({
    context: { scope: `project:${params.id}`, page: "project", stage: ["Imagine and Create", "Set the Stage", "Showtime!"][workflowStep], section: workflowStep === 0 ? ["Create with Jewel", "Assets & tools", "Scenes & effects"][workshopStep] : undefined, assetCount: project?.assets.length || 0, toolCount: project ? realProjectTools(project).filter(tool => tool.type !== "youtube").length : 0, controlCount: project?.controls.length || 0, selection: selectedAssetKey ? project?.assets.find(a => (a.storageKey || a.name) === selectedAssetKey)?.name : undefined, status: assetStatus || saveStatus, busy: building || assetBusy },
    execute: project ? runAssistantTask : undefined,
    undo: aiUndo ? undoAssistantEdit : undefined,
    resumeMedia: mediaPlayback?.start,
    navigate: target => {
      if (!project) return false;
      if (target === "game-plan") { openRenameTitle(); return true; }
      if (target === "materials") { openSavedWorkshop(1); return true; }
      if (target === "library") { setLibraryDrawerOpen(true); return true; }
      if (target === "scenes") { openSavedWorkshop(2); return true; }
      if (target === "background") { requestBuildEntry("background"); return true; }
      if (target === "add-items") { requestBuildEntry("add"); return true; }
      if (target === "test") { requestBuildEntry("test"); return true; }
      if (target === "publish-review") { chooseWorkflowStep(2); return true; }
      if (target === "media-generator") { openJewelForGeneration(); return true; }
      if (target === "game-tools") { openWorkshopTool("tools"); return true; }
      if (target === "web-research") {
        requestBuildEntry("test");
        requestAnimationFrame(() => { requestResearchOpen(); document.querySelector('.web-research-search input')?.scrollIntoView({ block: "center" }); (document.querySelector('.web-research-search input') as HTMLInputElement | null)?.focus(); });
        return true;
      }
      if (target === "media-editor") {
        openSavedWorkshop(1);
        const index = selectedAssetKey ? project.assets.findIndex(a => (a.storageKey || a.name) === selectedAssetKey) : -1;
        if (index >= 0) setEditingAssetIndex(index);
        else setAssetStatus("Select the image or video you want to edit from your media library.");
        return true;
      }
      return false;
    },
  });
  const ccssBuilder=useCityCrimeSceneBuilder({project,projectRef,persist,setAssetStatus,ccssEntitled,toolDefaults,toolLibrary:TOOL_LIBRARY,onAskJewel:openJewel,onUpload:()=>{setBackgroundIntent(false);fileInputRef.current?.click();}});
  if (loadFailed) return <main className="loading-page"><div className="ai-orb">✦</div><h1>Project not found</h1><p>This project does not exist or you do not have access to it.</p><p><a href="/projects">Return to your projects</a></p></main>;
  if (!project) return <main className="loading-page"><div className="ai-orb">✦</div><h1>Loading your project...</h1></main>;
  const firstActionTaken = entryStages[workflowStep] ?? hasExistingEntryAction(project, workflowStep);
  const backgroundChosen = hasExistingEntryAction(project, 1);
  const backgroundChoicesAvailable = project.assets.some(asset => ["image", "video"].includes(assetCategory(asset)))
    || project.gameTools.some(tool => tool.enabled && ["blank-board", "trivia-board"].includes(tool.type));
  const workshopTask = workshopGuidance(project, workshopStep);
  const workshopActions: Record<WorkshopIntent, () => void> = {
    plan: openRenameTitle,
    materials: () => chooseWorkflowStep(0, 1),
    media: () => openJewelForGeneration(),
    generate: () => openJewelForGeneration(),
    tools: () => openWorkshopTool("tools"),
    scene: () => { setEditingComposition(undefined); setShowAssetComposer(true); },
    library: () => openSavedWorkshop(1),
    scenes: () => openSavedWorkshop(2),
    build: () => chooseWorkflowStep(1),
  };
  const primaryWorkshopIntent = firstActionTaken ? workshopTask.nextActions[0].intent : workshopTask.firstAction.intent;
  const entryCopy = [
    {
      ...workshopTask,
      firstAction: { label: workshopTask.firstAction.label, onClick: workshopActions[workshopTask.firstAction.intent] },
      nextActions: workshopTask.nextActions.map(action => ({ label: action.label, onClick: workshopActions[action.intent] })),
    },
    {
      stage: "Set the Stage", firstTitle: "Choose your starting background (optional)",
      firstDescription: "Pick an image, video, or interactive board for your starting screen — or skip it and add items first; a background can be added anytime. If you have not made one yet, create it in Imagine and Create.",
      firstAction: {
        label: backgroundChoicesAvailable ? "Choose my background" : "Create a background in Imagine and Create",
        onClick: () => {
          if (backgroundChoicesAvailable) requestBuildEntry("background");
          else openJewelForGeneration();
        },
      },
      nextQuestion: backgroundChosen ? "What would you like to add to your game?" : "Which background would you like to use?",
      nextDescription: backgroundChosen ? "Your starting scene is selected. Choose a saved creation to add, or open rehearsal to try the controls." : "Choose a saved background or board, or make one in Imagine and Create. Selecting it does not publish your game.",
      nextActions: backgroundChosen ? [
        { label: "Add a game item", onClick: () => requestBuildEntry("add") },
        { label: "Open draft rehearsal", onClick: () => requestBuildEntry("test") },
      ] : [
        { label: "Browse saved backgrounds", onClick: () => requestBuildEntry("background") },
        { label: "Create a background", onClick: () => openJewelForGeneration() },
      ],
    },
    {
      stage: "Showtime!", firstTitle: "Review your draft before publishing",
      firstDescription: "Open rehearsal and check what viewers see alongside your private host controls. This stays in your draft.",
      firstAction: { label: "Review my draft", onClick: () => requestBuildEntry("test") },
      nextQuestion: "Did your draft behave the way you expected?",
      nextDescription: "Opening rehearsal is not proof that the game is tested. Check your media and show, reveal, play, and stop buttons before publishing.",
      nextActions: [
        { label: "Review publishing checks", onClick: () => {
          const review = document.querySelector<HTMLElement>('[aria-label="Before publishing"]');
          review?.scrollIntoView({ behavior: "smooth", block: "center" });
          review?.focus({ preventScroll: true });
        } },
        { label: "Rehearse again", onClick: () => requestBuildEntry("test") },
      ],
    },
  ][workflowStep];
  const visibleAssets=project.assets.filter(asset=>{
    const kind=assetCategory(asset);
    return categoryMatchesFilter(kind, assetKindFilter) && (!assetSearch.trim()||`${asset.name} ${asset.type}`.toLowerCase().includes(assetSearch.trim().toLowerCase()));
  });
  const selectedAssetIndex=selectedAssetKey?resolveAssetIndex(project.assets,selectedAssetKey,selectedAssetOccurrence):-1;
  const selectedAsset=selectedAssetIndex>=0?project.assets[selectedAssetIndex]:null;
  const editingBoard=project.gameTools.find(t=>t.id===boardDesignerId)||(boardDraft&&boardDraft.id===boardDesignerId?boardDraft:undefined);
  const listEditorTool=listEditorId?project.gameTools.find(t=>t.id===listEditorId)||(listDraft&&listDraft.id===listEditorId?listDraft:undefined):undefined;
  const cardEditorTool=newCardEditorId?project.gameTools.find(t=>t.id===newCardEditorId)||(cardDraft&&cardDraft.tool.id===newCardEditorId?cardDraft.tool:undefined):undefined;
  // The project's ONE file input lives at page level (uploads/library
  // accessibility audit, 2026-11-12): rendered once here and carried
  // into every return path below — the main workspace, the Board
  // Designer and the City Crime Scene builder — so uploads work on
  // every surface, including the full-screen creation editors, which
  // render no Jewel panel to hide an input inside. Every upload
  // button in the app just clicks this input via fileInputRef.
  const fileInputElement=<input ref={fileInputRef} type="file" hidden multiple accept={UPLOAD_ACCEPT} onChange={handleFiles}/>;
  // The zip destination prompt, carried into every return path
  // beside the file input for the same reason: a zip uploaded from
  // the Board Designer or the City Crime Scene builder must still
  // get its pool-or-individual question answered, never hang.
  const zipPromptElement=zipPrompt ? <div className="zip-prompt-backdrop" onKeyDown={event=>{if(event.key==="Escape")answerZipPrompt(null);}}><div className="confirm-dialog zip-prompt" role="dialog" aria-modal="true" aria-label={`How should ${zipPrompt.zipName} land?`}><div className="confirm-dialog-panel"><h3>How should {zipPrompt.zipName} land?</h3><p>It holds {zipPrompt.contents}. Put everything in one pool named after the zip, or add each file to your library on its own?</p><div className="confirm-dialog-actions zip-prompt-actions"><button type="button" className="outline-btn" onClick={()=>answerZipPrompt(null)}>Cancel</button><button type="button" className="outline-btn" onClick={()=>answerZipPrompt("individual")}>Individual files</button><button type="button" className="build-btn" autoFocus onClick={()=>answerZipPrompt("pool")}>One pool</button></div></div></div></div> : null;
  const ccssBuilderView=ccssBuilder.renderBuilder();
  if(ccssBuilderView)return <>{fileInputElement}{zipPromptElement}{ccssBuilderView}</>;
  if(editingBoard)return <main className="workspace-page">{fileInputElement}{zipPromptElement}{libraryDrawerElement}<div className="jewel-access-bar"><button type="button" className="build-btn" aria-label="Open your project library" onClick={() => setLibraryDrawerOpen(true)}>📚 Library ({libraryItemCount(project)})</button><button type="button" className="build-btn ask-jewel-btn" aria-label="Ask Jewel" onClick={()=>{setBoardDesignerId("");setBoardDraft(null);openJewel();}}>✦ Ask Jewel</button><span className="jewel-access-upload"><button type="button" className="build-btn" onClick={()=>{setBackgroundIntent(false);fileInputRef.current?.click();}}>Upload</button><small className="upload-caption">{UPLOAD_CAPTION}</small></span></div><BoardDesigner key={editingBoard.id} project={project} tool={editingBoard} deferSave={!project.gameTools.some(t=>t.id===editingBoard.id)} onSave={next=>{const current=projectRef.current||project;const exists=current.gameTools.some(t=>t.id===next.id);persist({...current,gameTools:exists?current.gameTools.map(t=>t.id===next.id?{...next,config:{...next.config,...(t.type==='trivia-board'?{categories:t.config.categories}: {})}}:t):[...current.gameTools,next]});}} onClose={()=>{setBoardDesignerId("");setBoardDraft(null);}} onCreateArtwork={()=>{setBoardDesignerId("");setBoardDraft(null);setDraft("Create a seamless animated game board background. Keep game spaces readable.");openJewel();}}/></main>;
  // Talk Show Imagine and Create (Jessica, 2026-11-04): a bare top
  // (Rename · Save project · Delete), no generic workshop frame, and no
  // guided path on the page at all — Jewel's conversation carries the
  // sequence and the check-offs, and the page's one visual stage shows
  // her current topic (their stored work, or the examples). Set the
  // Stage stays gated until every topic is complete — done or skipped.
  // Every other kind and stage renders as before.
  const talkCreateView = project.kind === "talk" && workflowStep === 0;
  // Set the Stage — review spaces (Jessica, 2026-11-04): for gameshow,
  // talk and radio, stage 1 is no longer the Build Space workbench. The
  // page shows ONLY Jewel's conversation at the top and, immediately
  // past her, the overlay and dashboard reviews sharing one spot on
  // a toggle (components/StageReview.tsx); adding, staging and
  // wiring happen through Jewel, items drag across the reviews, and
  // everything stays editable up to publish. Nothing else renders on
  // this page — no flow heading, no nav note, no pending-video or
  // background-destination blocks above the surface, no workshop
  // shelf or guide below it. Talk's frame at this stage follows its
  // finished stage-0 treatment (the bare top), since Talk never had
  // a buildspace of its own. Radio joined the review spaces with its
  // own build (2026-11-24) — before that it kept the existing Build
  // Space untouched, its category parked; multiplayer has its own
  // Game Night stage instead.
  const stageReviewView = workflowStep === 1 && (project.kind === "gameshow" || project.kind === "talk" || project.kind === "radio");
  const talkBareFrame = talkCreateView || (project.kind === "talk" && stageReviewView);
  // Gameshow Imagine and Create (Jessica, 2026-11-04): the same
  // light frame as Talk — a bare top (Rename · Save project ·
  // Delete), no flow heading, no Current Task entry guide, and
  // Jewel's conversation inside the stage's work area instead of
  // the sidebar, with her progress strip withheld: the checklist
  // is hers, held in her conversation, never piled onto the page.
  const gameshowCreateView = project.kind === "gameshow" && workflowStep === 0;
  // Radio, DJ, or Karaoke Imagine and Create (2026-11-24): the same
  // light frame again — a bare top, Jewel's conversation inside her
  // own stage (components/RadioStage) instead of the sidebar, her
  // progress strip withheld, and no game-plan form: the branch the
  // creator picked at creation (project.radioBranch) heads the
  // stage, and everything else happens by talking to her.
  const radioCreateView = project.kind === "radio" && workflowStep === 0;
  const lightCreateFrame = talkBareFrame || gameshowCreateView || radioCreateView;
  // Game Night (Off-Stream Multiplayer) — Imagine & Create and Set
  // the Stage (Jessica, 2026-11-15): the same light treatment as
  // Gameshow/Talk, for the kind that has no host, no stream and no
  // dashboard. Stage 0 shows the game itself as pictured pieces with
  // Jewel as the doorway and the library below (GameNightStage);
  // stage 1 is see it, test it, publish it, share it
  // (GameNightSetStage). The old shared workshop — the game-plan
  // form, the progress machinery, the livestream preview, the Build
  // Space staging — never renders for this kind: the flow section
  // and the workspace grid below stand down wholesale in these two
  // views, and Jewel's panel in them is the cloned instance under
  // jewelPanelElement (progress strip withheld, game-night words).
  // Every other kind and stage renders exactly as before.
  const gameNightCreateView = project.kind === "multiplayer" && workflowStep === 0;
  const gameNightSetView = project.kind === "multiplayer" && workflowStep === 1;
  // Game Night step 2 is its own view too (kind purity, Jessica,
  // 2026-12-12): Publish & Share — never the shared livestream publish
  // flow with its overlay, dashboard, rehearsal and TikTok sections.
  const gameNightPublishView = project.kind === "multiplayer" && workflowStep === 2;
  const gameNightViews = gameNightCreateView || gameNightSetView || gameNightPublishView;
  // Talk stage movement is FREE (Jessica, 2026-11-24): the creator
  // moves between Imagine and Create, Set the Stage and Showtime! by
  // their own click, in both directions — no topic-completion lock,
  // and Jewel never prompts the move. Her topic check-offs stay
  // invisible bookkeeping only. (The completion gate that locked
  // stages 1 and 2 until every Imagine and Create topic was
  // done-or-skipped was removed on her word.)
  const draftOverlay = <>{(() => { const selected = project.assets.filter(a => assetPlaced(a) && (a.url || a.storageKey)); const bg = project.assets.find(a => runtime.backgroundKey && (a.storageKey || a.name) === runtime.backgroundKey) || selected.find(a => a.role === "background"); const layers = selected.filter(a => a.role !== "background"); // Defect 1 (Jessica, 2026-12-17 21:20 CST): the staging Overlay preview shows exactly what the audience will see, so it hides the background exactly like the published overlay does — when a card or clip is showing, the backdrop asset and its backdrop text hide and the card replaces them; when the card is hidden (press 3) or a clip ends, the states clear and the looping background comes back. PR #293 gated only the published overlay page, so a freshly drawn card sat on top of the still-visible backdrop here. The draft runtime's card states are the staging states (a dashboard press updates them at once), and youtubePreview is the staging clip state.
 const hideBackground = overlayBackgroundHidden(project, runtime.cardStates, youtubePreview, runtime.backgroundOnly); if(runtime.backgroundOnly)return <>{bg && <OverlayAsset asset={bg} background playing forceMuted={runtime.backgroundMuted} className="builder-preview-background"/>}</>; return <>{bg && !hideBackground && <OverlayAsset asset={bg} background playing forceMuted={runtime.backgroundMuted} className="builder-preview-background"/>}{bg && !hideBackground && assetBackdropText(bg) && <BackdropTextLayer spec={assetBackdropText(bg)!}/>}{bg && !hideBackground && assetPromptText(bg) && <BackdropTextLayer spec={assetPromptText(bg)!} placement="lower"/>}<div className="builder-preview-layers">{layers.map((a,i) => <OverlayAsset key={(a.storageKey || a.name)+i} asset={a} className="builder-preview-media"/>)}</div>{(() => { const trivia = (project.gameTools || []).find(t => t.type === "trivia-board" && t.enabled && t.inOverlayBuild); const config:any = triviaConfig || trivia?.config; if (!trivia || !Array.isArray(config?.categories) || !config.categories.length) return null; if (activeTrivia) { const [ci,qi]=activeTrivia.split(":").map(Number); const cat=config.categories[ci]; const q=cat?.questions?.[qi]; if (!cat || !q) return null; return <div className="runtime-trivia" style={overlayToolPlacement(trivia)}><div className="runtime-trivia-board-label">NEON TRIVIA NIGHT</div><div className="runtime-trivia-category">{cat.name}</div><div className="runtime-trivia-value">{q.value}</div><div className="runtime-trivia-question">{q.prompt}</div>{triviaAnswerRevealed&&<div className="runtime-trivia-answer"><span>ANSWER</span>{q.answer}</div>}{q.source&&<div className="runtime-trivia-source">Source: {q.source}</div>}</div>; } if(trivia.config.triggerOnly)return null; return <div className="runtime-jeopardy" style={overlayToolPlacement(trivia)}><BoardArtwork tool={trivia} project={project}/><div className="runtime-jeopardy-title">NEON TRIVIA NIGHT</div><div className="runtime-jeopardy-grid">{config.categories.map((cat:any,ci:number)=><div className="runtime-jeopardy-column" key={`${cat.name}-${ci}`}><div className="runtime-jeopardy-category">{cat.name}</div>{(cat.questions||[]).slice(0,5).map((q:any,qi:number)=><div className={`runtime-jeopardy-value ${q.used?"used":""}`} key={`${q.value}-${qi}`}>{q.used?"USED":`${q.value}`}</div>)}</div>)}</div><div className="runtime-jeopardy-help">Choose a clue from the Trivia Board controls</div></div>; })()}</>; })()}{!runtime.backgroundOnly && (<><StandingTools project={project} states={runtime.cardStates} bankStates={runtime.bankStates} deckStates={runtime.deckStates} soundStates={runtime.soundStates}/><RuntimeActionLayers runtime={runtime} project={project} ccssEntitled={ccssEntitled}/>{project.gameTools.filter(t=>t.enabled&&t.type==="dj-deck").map(t=><DjDeckEngine key={`engine-${t.id}`} project={project} tool={t} state={runtime.deckStates[t.id]}/>)}<YouTubeOverlayPlayer state={youtubePreview} interactive timerVideo={runtime.timerVideo} onStatus={(feedback)=>{youtubeActualPosition.current=feedback.position;setYoutubeFeedback(previous=>previous?.playbackId===feedback.playbackId && previous.status===feedback.status && previous.errorCode===feedback.errorCode ? previous : {playbackId:feedback.playbackId,status:feedback.status,errorCode:feedback.errorCode});}}/>{previewAction&&<CompositionPlayer key={`${previewAction.control.id}-${previewAction.at}`} composition={previewAction.composition} assets={project.assets} placement={previewAction.control.overlayResult||defaultOverlayResult} startedAt={previewAction.at} onEnd={()=>setPreviewAction(null)}/>}</>)}</>;
  const jewelPanelElement = (
      <WorkshopAiPanel
        workflowStep={workflowStep}
        workshopStep={workshopStep}
        buildAiOpen={buildAiOpen}
        setBuildAiOpen={setBuildAiOpen}
        building={building}
        draft={draft}
        setDraft={setDraft}
        sendMessage={sendMessage}
        promptRef={promptRef}
        fileInputRef={fileInputRef}
        project={project}
        workflow={evaluateWorkflow(project)}
        onNavigateStep={goToWorkflowStep}
        aiUndo={aiUndo}
        showBoardTemplates={showBoardTemplates}
        showToolTemplates={showToolTemplates}
        triviaBusy={triviaBusy}
        addGameTool={addGameTool}
        onCreateCard={createWorkshopCard}
        onNewList={openNewList}
        onGenerateTriviaList={() => { void generateTriviaList(); }}
        jewelProgress={jewelProgress}
        assetStatus={assetStatus}
        addedPlaylist={addedPlaylist && addedPlaylist.projectId === project.id ? addedPlaylist : null}
        persist={persist}
        setAiUndo={setAiUndo}
        ccssEntitled={ccssEntitled}
        onAddTemplate={applyTemplateToProject}
        stageReview={stageReviewView}
        viewerIsAdmin={viewerIsAdmin}
        onClearChat={() => setConfirmingClearChat(true)}
        onRemoveMessage={(index) => setMessagePendingRemove(index)}
      />
  );
  // Jewel's panel for the three Game Night views: the same panel, the
  // same conversation and handlers — cloned with the review flag so
  // her progress strip, her Back button and her template piles stand
  // down (Jewel owns the check-offs invisibly), and with the
  // game-night flag so her stage-1 words speak game night instead of
  // livestream wiring. Only the Game Night stages render this clone;
  // the shared element above is untouched for every other view.
  const gameNightJewelPanel = cloneElement(jewelPanelElement, { stageReview: true, gameNight: true });
  return <main className="workspace-page">
    {fileInputElement}
    {zipPromptElement}
    {libraryDrawerElement}
    <header className="workspace-topbar"><Link href="/" className="back">← TTCGameLab</Link><div className="workspace-title">{renamingProject ? <form onSubmit={saveProjectTitle} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><input autoFocus aria-label="Project title" maxLength={100} value={projectTitleDraft} onChange={event => { setProjectTitleDraft(event.target.value); }} onKeyDown={event => { if (event.key === "Escape") setRenamingProject(false); }} style={{ minWidth: 180, maxWidth: "35vw", padding: "8px 10px", borderRadius: 8, color: "#fff", background: "#172032", border: "1px solid #3ddde6" }}/><button type="submit">Save</button><button type="button" onClick={() => setRenamingProject(false)}>Cancel</button></form> : <>{project.name} <button type="button" aria-label="Rename project" title="Rename project" onClick={() => { setProjectTitleDraft(project.name); setRenamingProject(true); }} style={{ marginLeft: 8, cursor: "pointer" }}>✎ Rename</button></>}{!lightCreateFrame && <span>{project.status}</span>}{!lightCreateFrame && <label style={{ marginLeft: 10, fontSize: 12.5, color: "#8a96a8" }}>Kind <select aria-label="Project kind" value={project.kind || ""} onChange={event => { const value = event.target.value; persist({ ...project, kind: value ? (value as Project["kind"]) : undefined, updatedAt: "just now" }); }} style={{ padding: "6px 8px", borderRadius: 8, color: "#fff", background: "#172032", border: "1px solid #2b3a55", fontSize: 12.5 }}><option value="">Not set</option>{PROJECT_KINDS.map(info => { const gated = isKindGatedFor(info.id, viewerEmail) && project.kind !== info.id; return <option key={info.id} value={info.id} disabled={gated}>{gated ? `${info.title} — Coming Soon!` : info.title}</option>; })}</select></label>}{viewerIsAdmin && !lightCreateFrame && <span style={{ marginLeft: 10, fontSize: 12.5, color: "#8a96a8" }}>{creatorEmail ? `Created by ${creatorEmail}` : "Creator unknown"}</span>}</div><div className="workspace-actions"><button type="button" className="build-btn" aria-label="Open your project library" onClick={() => setLibraryDrawerOpen(true)}>📚 Library ({libraryItemCount(project)})</button>{/* The Upload button lives here, always visible (Jessica, 2026-12-16): Imagine and Create is one page — title, idea, Jewel, Library, Upload — and the button must never be hidden behind a step or a panel. */}<button type="button" className="build-btn" aria-label="Upload files" onClick={()=>{setBackgroundIntent(false);fileInputRef.current?.click();}}>⬆ Upload</button>{!lightCreateFrame && <button type="button" className="build-btn ask-jewel-btn" aria-label="Ask Jewel" onClick={openJewel}>✦ Ask Jewel</button>}{workflowStep===1&&<div className="workspace-history-group" role="group" aria-label="Undo and redo"><button type="button" className="outline-btn" onClick={undoManualEdit} disabled={historyDepth.undo===0} title="Undo (Ctrl+Z)">&#8617; Undo</button><button type="button" className="outline-btn" onClick={redoManualEdit} disabled={historyDepth.redo===0} title="Redo (Ctrl+Y)">&#8618; Redo</button></div>}<div className="workspace-save-group"><button type="button" className="build-btn" onClick={saveProgress} disabled={saveBusy || assetBusy || building}>{saveBusy ? "Saving…" : lightCreateFrame ? "Save project" : "Save progress"}</button>{!lightCreateFrame && <small role="status" aria-live="polite">{saveStatus || "Draft changes save automatically."}</small>}</div><button type="button" onClick={handleDeleteProject} className="danger-btn">Delete Project</button></div></header>
    <section className={"workshop-flow"+(workflowStep===1?" compact-build-heading":"")} ref={workflowRef} aria-label="Project workflow">
      {!gameNightViews && <>
      {!lightCreateFrame && !stageReviewView && <div className="workshop-flow-heading">
        <div><small>{workflowStep === 0 ? workshopTask.stage : ["Imagine and Create", "Set the Stage", "Showtime!"][workflowStep]}</small><h1>{["Brainstorm & create", "Build & implement", "Review & publish"][workflowStep]}</h1></div>
        <Link href="/guide" target="_blank" rel="noreferrer" className="outline-btn">How to use TTCGameLab</Link>
      </div>}
{!stageReviewView && workflowStep !== 0 && mediaPlayback && <div role="status" className="media-playback-ready"><p>Your video is ready to trim. Start rendering with audio.</p><button type="button" className="build-btn" onClick={mediaPlayback.start}>Start video trim</button></div>}      <ProjectWorkflowNav stage={workflowStep} workshopSection={workshopStep} onStageChange={chooseWorkflowStep}
        isMultiplayer={project.kind === "multiplayer"}
        bare={lightCreateFrame || stageReviewView}
        entryGuide={talkCreateView || gameshowCreateView || radioCreateView || stageReviewView ? undefined : <WorkflowEntryGuide {...entryCopy} started={firstActionTaken}
          firstAction={{ ...entryCopy.firstAction, onClick: () => { markEntryStage(workflowStep, true); entryCopy.firstAction.onClick(); } }}
          onShowFirst={() => markEntryStage(workflowStep, false)} />} />
      {workflowStep === 0 && project.kind === "gameshow" && (
        <GameshowStage
          jewelPanel={jewelPanelElement}
          onEnterJewel={enterJewelFromScene}
          project={project}
          requestedArea={jewelStageArea?.projectId === project.id ? jewelStageArea.stepId : null}
          workflow={evaluateWorkflow(project)}
          onSaveProject={persist}
          onNavigateStep={selectGameshowStep}
          onAskJewel={askJewel}
          onOpenJewel={openJewel}
          ccssEntitled={ccssEntitled}
          doors={{
            openBoardDesigner: id => setBoardDesignerId(id),
            openCardEditor: id => setNewCardEditorId(id),
            openListEditor: id => setListEditorId(id),
            openMediaEditor: index => setEditingAssetIndex(index),
            openComposer: () => { setEditingComposition(undefined); setShowAssetComposer(true); },
            applyTemplate: applyTemplateToProject,
            upload: () => { setBackgroundIntent(false); fileInputRef.current?.click(); },
            openNewList,
            openBoardTemplates: () => openWorkshopTool("boards"),
            openToolTemplates: () => openWorkshopTool("tools"),
            showAsset: (key, occurrence) => { selectAsset(key, occurrence); openSavedWorkshop(1); },
            openCityCrimeScene: ccssBuilder.openCityCrimeScene,
            downloadTriviaPdf,
            showSavedWork: () => openSavedWorkshop(1),
            deleteAsset: handleDeleteAsset,
          }}
        />
      )}
      {workflowStep === 0 && project.kind === "talk" && (
        <TalkshowStage
          jewelPanel={jewelPanelElement}
          onEnterJewel={enterJewelFromScene}
          project={project}
          requestedTopic={jewelStageArea?.projectId === project.id ? jewelStageArea.stepId : null}
          workflow={evaluateWorkflow(project)}
          onSaveProject={persist}
          doors={{
            uploadMedia: () => { setBackgroundIntent(false); fileInputRef.current?.click(); },
            askJewelToStage: (key, assetName) => { const current = projectRef.current || project; const asset = current.assets.find(a => (a.storageKey || a.name) === key); if (!asset) return; askJewel(`Put the "${assetName || asset.name}" backdrop on my overlay.`); },
            openMediaEditor: index => setEditingAssetIndex(index),
            openListEditor: id => setListEditorId(id),
            openCardEditor: id => setNewCardEditorId(id),
            createQuizCards: () => createWorkshopCard("question"),
            addYoutube: () => { void addGameTool("youtube"); },
            openComposer: () => { setEditingComposition(undefined); setShowAssetComposer(true); },
            showSavedWork: () => openSavedWorkshop(1),
            deleteAsset: handleDeleteAsset,
          }}
        />
      )}
      {workflowStep === 0 && project.kind === "radio" && (
        <RadioStage
          jewelPanel={jewelPanelElement}
          onEnterJewel={enterJewelFromScene}
          project={project}
          onSaveProject={persist}
          onAskJewel={askJewel}
          doors={{
            showSavedWork: () => openSavedWorkshop(1),
          }}
        />
      )}

      {workflowStep === 2 && <div className="workshop-publish-links">{project.publishedSnapshot ? <><h3>Your published experience</h3><p>The dashboard controls your overlay. Keep its host link private.</p><div><button type="button" className="outline-btn" onClick={copyDashboardLink}>Copy private dashboard URL</button><button type="button" className="outline-btn" onClick={() => void openDashboard()}>Open dashboard</button><button type="button" className="outline-btn" onClick={() => void resetDashboardLink()}>Reset dashboard link</button><Link className="outline-btn" href={projectUrl + "/overlay"} target="_blank" rel="noreferrer">Open overlay</Link><button type="button" className="outline-btn" onClick={async () => {try {await navigator.clipboard.writeText(new URL(projectUrl + "/overlay",window.location.origin).toString());setDashboardLinkStatus("Overlay URL copied. Add it as a browser source in your streaming software.");} catch {setDashboardLinkStatus("Open the overlay and copy its address.");}}}>Copy overlay URL</button><button type="button" className="outline-btn" onClick={() => void copyAudioLink()}>Copy audio URL</button></div><p className="publish-url-line">Overlay URL (for your streaming software): <code>{new URL(projectUrl + "/overlay", window.location.origin).toString()}</code></p><p className="publish-url-line">Audio URL (every sound your game makes plays here): <code>{new URL(projectUrl + "/audio", window.location.origin).toString()}</code></p>{hostKey ? <p className="publish-url-line">Private dashboard URL (keep it secret): <code>{new URL(privateDashboardUrl, window.location.origin).toString()}</code></p> : <p className="publish-url-line">Private dashboard URL: this browser does not have the current link yet. Open or copy the dashboard above to recover it here, or use Reset dashboard link to make a new one.</p>}</> : <p>Your two URLs will be available after publishing.</p>}{publishNotice && <p role="status">{publishNotice}</p>}{dashboardLinkStatus && <p role="status">{dashboardLinkStatus}</p>}</div>}
      {workflowStep === 2 && project.kind === "multiplayer" && <GameNightShare projectId={project.id} published={!!project.publishedSnapshot} />}
      {workflowStep === 2 && <section className="publish-review" aria-label="Before publishing" tabIndex={-1}>
        <h3>{project.publishedSnapshot ? "Publishing checks" : "Before you publish"}</h3>
        {(() => {
          const issues = buildReadiness(project);
          const review = publishReviewSummary(project, issues);
          const titleOk = review.titleOk;
          const buttonsOk = project.controls.length > 0;
          const hasBackground = project.assets.some(asset => asset.role === "background" && assetPlaced(asset));
          return <ul className="publish-checklist">
            <li><span aria-hidden="true">{titleOk ? "✓" : "!"}</span><span>{titleOk ? `Title is set: "${project.name}".` : "Give your show its real name."}</span>{!titleOk && <button type="button" className="outline-btn" onClick={openRenameTitle}>Rename</button>}</li>
            {review.dashboardRow && <li><span aria-hidden="true">{buttonsOk ? "✓" : "!"}</span><span>{buttonsOk ? `${project.controls.length} dashboard button${project.controls.length === 1 ? "" : "s"} ready.` : "No dashboard buttons yet — the host has nothing to press."}</span>{!buttonsOk && <button type="button" className="outline-btn" onClick={() => requestBuildEntry("add", true)}>Fix in Set the Stage</button>}</li>}
            {issues.map(issue => <li key={issue.id}><span aria-hidden="true">!</span><span>{issue.message}</span><button type="button" className="outline-btn" onClick={() => fixChecklistIssue(issue)}>{issue.kind === "asset" || (issue.kind === "tool" && issue.fix === "customize") ? "Fix in Imagine and Create" : "Fix in Set the Stage"}</button></li>)}
            {!hasBackground && <li><span aria-hidden="true">–</span><span>No background yet — plain dark overlay. Fine if you like it.</span><button type="button" className="outline-btn" onClick={fixMissingBackground}>Fix in Imagine and Create</button></li>}
            {review.checksOut && <li><span aria-hidden="true">✓</span><span>All set — ready to publish.</span></li>}
          </ul>;
        })()}
        <p>Rehearse a full round in Build Space first.</p>
        {publishOutcome && <p className="publish-outcome" role="status">{publishOutcome}</p>}
        <div className="publish-review-actions"><button type="button" className="outline-btn" onClick={() => chooseWorkflowStep(1)}>Return to Build Space</button><button className="build-btn" type="button" onClick={publish} disabled={publishing || assetBusy || building}>{publishing ? "Publishing…" : project.publishedSnapshot ? "Publish latest changes" : "Publish experience"}</button></div>
      </section>}
      {workflowStep === 2 && <section className="publish-review" aria-label="TikTok LIVE Studio setup">
        <h3>Connect your overlay to TikTok LIVE Studio</h3>
        <ol>
          <li>In LIVE Studio: <strong>Add source → Link</strong>, paste your overlay URL.</li>
          <li>Match the size to your scene. Check the mobile preview.</li>
          <li>Control it from your private dashboard — never use that link as the audience source.</li>
          <li>Before going live, test everything in LIVE Studio.</li>
        </ol>
        <p>Editor previews don’t guarantee playback in your streaming setup.</p>
        <a className="outline-btn" href="https://www.tiktok.com/live/studio/help/article/Get-started-with-your-first-LIVE/Whats-a-source?lang=en" target="_blank" rel="noreferrer">TikTok’s source setup guide</a>
      </section>}
      </>}
      {gameNightViews && <>
        <ProjectWorkflowNav stage={workflowStep} workshopSection={workshopStep} onStageChange={chooseWorkflowStep} isMultiplayer={project.kind === "multiplayer"} bare />
        {gameNightCreateView && (
          <GameNightStage
            project={project}
            onSaveProject={persist}
            jewelPanel={gameNightJewelPanel}
            onEnterJewel={enterJewelFromScene}
            onAskJewel={askJewel}
            doors={{
              openListEditor: id => setListEditorId(id),
              openBoardDesigner: id => setBoardDesignerId(id),
              openMediaEditor: index => setEditingAssetIndex(index),
              upload: () => { setBackgroundIntent(false); fileInputRef.current?.click(); },
              deleteAsset: handleDeleteAsset,
            }}
          />
        )}
        {gameNightSetView && (
          <GameNightSetStage
            project={project}
            jewelPanel={gameNightJewelPanel}
            onPublish={publish}
            publishing={publishing}
            publishOutcome={publishOutcome}
            doors={{
              openListEditor: id => setListEditorId(id),
              openBoardDesigner: id => setBoardDesignerId(id),
              openMediaEditor: index => setEditingAssetIndex(index),
              upload: () => { setBackgroundIntent(false); fileInputRef.current?.click(); },
              deleteAsset: handleDeleteAsset,
            }}
          />
        )}
        {gameNightPublishView && (
          <GameNightPublish
            project={project}
            jewelPanel={gameNightJewelPanel}
            onPublish={publish}
            publishing={publishing}
            publishOutcome={publishOutcome}
          />
        )}
      </>}

    </section>
    {!gameNightViews && <div data-workshop-section={workflowStep === 0 ? workshopStep : undefined} className={"workspace-grid workflow-layout workflow-stage-" + workflowStep + (workflowStep!==0 ? " general-build-space" : "")}>
      {!stageReviewView && workflowStep !== 0 && Boolean(project.pendingVideos?.length) && <section aria-label="Pending video generation" className="idea-card"><strong>Video requests awaiting a result</strong><p>Check a saved request without generating another copy.</p>{project.pendingVideos?.map(job => <div key={job.videoId}><p>{job.prompt}</p>{assetBusy ? <p role="status">Already checking — the finished video will appear in your assets automatically.</p> : <button type="button" className="outline-btn" disabled={building} onClick={() => void generateAsset("video", job.prompt, { pendingVideo: job }).catch(() => undefined)}>Check video result</button>}</div>)}</section>}
      {talkCreateView || gameshowCreateView || radioCreateView || stageReviewView ? null : jewelPanelElement}
      {!stageReviewView && workflowStep === 1 && backgroundDestinationKey&&(()=>{const asset=project.assets.find(a=>(a.storageKey||a.name)===backgroundDestinationKey);return asset?<section><BackgroundDestination project={project} asset={asset} onChange={persist}/><button type="button" onClick={()=>setBackgroundDestinationKey("")}>Done choosing background destination</button></section>:null;})()}
      {/* The soundboard engine is the overlay side's hidden audio
          layer (Jessica, 2026-12-21): a pad press must sound on the
          overlay the moment the host presses it — and the staging
          Overlay/Dashboard tabs unmount each other, so an engine
          inside the overlay preview is gone the moment the host is
          on the Dashboard tab pressing pads. The engine lives here,
          outside both tabs, always mounted while Set the Stage is
          open. It renders only <audio> elements — no visible UI —
          and the dashboard panel still sends instructions only, never
          plays a sound itself. */}
      {workflowStep===1 && <>{project.gameTools.filter(t=>t.enabled&&t.type==="sound-board").map(t=><SoundBoardEngine key={`staging-sound-engine-${t.id}`} project={project} tool={t} state={runtime.soundStates[t.id]} onPadEnded={(toolId, padId) => { try { runtime.soundCommand(toolId, "stop-pad", padId); } catch { /* the pad already stopped; nothing to do */ } }} />)}</>}
      {workflowStep===1 && stageReviewView && <StageReview onOpenLibrary={() => setLibraryDrawerOpen(true)} ccssEntitled={ccssEntitled} jewelPanel={jewelPanelElement} onEnterJewel={enterJewelFromScene} focusControl={aiControlFocus} onSelect={setBuildSelection} cardStates={runtime.cardStates} backgroundMuted={runtime.backgroundMuted} timerTarget={runtime.timerVideo?.target} liveControlIds={runtime.runs.map(r => r.control.id)} feedback={lastWheelDraw ?? eventLog[0]} project={project} onChange={persist} overlay={draftOverlay} onTrigger={trigger} onWorkshop={()=>chooseWorkflowStep(0,1)} onYoutubeCommand={previewYoutube} youtubeState={youtubePreview} youtubeFeedback={youtubeFeedback} sequenceRunning={runtime.sequenceRunning} onStopSequence={runtime.stopSequence} sequenceError={runtime.sequenceError} onResetGame={resetDraftGame} onResetTurn={resetDraftTurn} dashboardScoreboard={()=><>{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&infoTypes.includes(t.type)).map(t=><GameInfoHostPanel key={t.id} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}</>} dashboardTopExtras={()=><>{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="sound-board").map(t=><SoundBoardHostPanel key={t.id} project={project} tool={t} state={runtime.soundStates[t.id]} onCommand={runtime.soundCommand}/>)}</>} dashboardExtras={()=><>{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="random-picker"&&t.config?.dashboardOnly!==true).map(t=><PickerHostPanel key={t.id} project={project} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}{project.gameTools.filter(t=>t.enabled&&(t.type==="question-card"||t.type==="blank-card")&&!(project.id===YIPPEE_KI_YAY_PROJECT_ID&&t.type==="question-card")).map(t=><QuestionHostPanel key={t.id} project={project} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="bank").map(t=><BankHostPanel key={t.id} tool={t} state={runtime.bankStates[t.id]} onCommand={runtime.bankCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="dj-deck").map(t=><DjDeckHostPanel key={t.id} project={project} tool={t} state={runtime.deckStates[t.id]} onCommand={runtime.deckCommand}/>)}</>}/>}
      {workflowStep===1 && !stageReviewView && <BuildSpace onOpenLibrary={() => setLibraryDrawerOpen(true)} ccssEntitled={ccssEntitled} onAddTemplate={applyTemplateToProject} onAskAi={openJewel} entryRequest={buildEntryRequest} onEntryHandled={finishBuildEntry} focusControl={aiControlFocus} onSelect={setBuildSelection} cardStates={runtime.cardStates} onPublishStep={()=>chooseWorkflowStep(2)} feedback={lastWheelDraw ?? eventLog[0]} project={project} onChange={persist} overlay={draftOverlay} onTrigger={trigger} onWorkshop={()=>chooseWorkflowStep(0,1)} youtubeOpen={youtubeToolOpen} onOpenYoutube={()=>setYoutubeToolOpen(true)} onCloseYoutube={()=>setYoutubeToolOpen(false)} onYoutubeCommand={previewYoutube} youtubeState={youtubePreview} youtubeFeedback={youtubeFeedback} sequenceRunning={runtime.sequenceRunning} onStopSequence={runtime.stopSequence} sequenceError={runtime.sequenceError} onResetGame={resetDraftGame} onResetTurn={resetDraftTurn} dashboardExtras={toolId=><>{!toolId&&<GoogleSearch projectId={project.id} onSavePool={(name,results)=>{const current=projectRef.current||project;const pool={...createCardList(),name,config:{entries:results.map(result=>({id:crypto.randomUUID(),text:result.summary||result.title,sourceUrl:result.url,sourceTitle:result.title})),cards:[]}};persist({...current,gameTools:[...current.gameTools,pool]});}}/>}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&infoTypes.includes(t.type)&&(!toolId||t.id===toolId)).map(t=><GameInfoHostPanel key={t.id} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="random-picker"&&t.config?.dashboardOnly!==true&&(!toolId||t.id===toolId)).map(t=><PickerHostPanel key={t.id} project={project} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}{project.gameTools.filter(t=>t.enabled&&(t.type==="question-card"||t.type==="blank-card")&&!(project.id===YIPPEE_KI_YAY_PROJECT_ID&&t.type==="question-card")&&(!toolId||t.id===toolId)).map(t=><QuestionHostPanel key={t.id} project={project} tool={t} state={runtime.cardStates[t.id]} onCommand={runtime.cardCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&t.type==="bank"&&(!toolId||t.id===toolId)).map(t=><BankHostPanel key={t.id} tool={t} state={runtime.bankStates[t.id]} onCommand={runtime.bankCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="dj-deck"&&(!toolId||t.id===toolId)).map(t=><DjDeckHostPanel key={t.id} project={project} tool={t} state={runtime.deckStates[t.id]} onCommand={runtime.deckCommand}/>)}{project.gameTools.filter(t=>t.enabled&&t.inToolbox&&t.type==="sound-board"&&(!toolId||t.id===toolId)).map(t=><SoundBoardHostPanel key={t.id} project={project} tool={t} state={runtime.soundStates[t.id]} onCommand={runtime.soundCommand}/>)}</>}/>}
      {!stageReviewView && workflowStep !== 0 && <WorkshopAssetsPanel
        workflowStep={workflowStep}
        workshopStep={workshopStep}
        project={project}
        persist={persist}
        assetSearch={assetSearch}
        assetKindFilter={assetKindFilter}
        visibleAssets={visibleAssets}
        selectedAssetKey={selectedAssetKey}
        selectedAssetOccurrence={selectedAssetOccurrence}
        onSelectAsset={selectAsset}
        selectedAsset={selectedAsset}
        showBoardGuide={showBoardGuide}
        triviaTopics={triviaTopics}
        guideBoardId={guideBoardId}
        activeTrivia={activeTrivia}
        primaryWorkshopIntent={primaryWorkshopIntent}
        saveStatus={saveStatus}
        dashboardLinkStatus={dashboardLinkStatus}
        privateDashboardUrl={privateDashboardUrl}
        projectUrl={projectUrl}
        chooseWorkflowStep={chooseWorkflowStep}
        openNewList={openNewList}
        copyDashboardLink={copyDashboardLink}
        closeTriviaQuestion={closeTriviaQuestion}
        placeSceneImage={placeSceneImage}
        saveAssetPools={saveAssetPools}
        beginBlank={beginBlank}
        spinWheel={spinWheel}
        setBackgroundIntent={setBackgroundIntent}
        setEditingComposition={setEditingComposition}
        setPositionAssetKey={setPositionAssetKey}
        setSideBySideTesting={setSideBySideTesting}
        setListEditorId={setListEditorId}
        setNewCardEditorId={setNewCardEditorId}
        fileInputRef={fileInputRef}
        openWorkshopTool={openWorkshopTool}
        onMakeVariation={makeVariation}
        onRenameAsset={renameProjectAsset}
        setShowBoardGuide={setShowBoardGuide}
        setShowAssetComposer={setShowAssetComposer}
        setAssetKindFilter={setAssetKindFilter}
        setAssetSearch={setAssetSearch}
        setAssetStatus={setAssetStatus}
        setBoardDesignerId={setBoardDesignerId}
        setEditingAssetIndex={setEditingAssetIndex}
        setGuideBoardId={setGuideBoardId}
        setTriviaTopics={setTriviaTopics}
        onDownloadTriviaPdf={downloadTriviaPdf}
        addGameTool={addGameTool}
        deleteComposition={deleteComposition}
        handleDeleteAsset={handleDeleteAsset}
        onDeleteTool={handleDeleteTool}
        pushWorkspaceCreation={pushWorkspaceCreation}
        revealTriviaAnswer={revealTriviaAnswer}
        toggleAssetInProject={toggleAssetInProject}
        toggleComposition={toggleComposition}
        triggerTriviaQuestion={triggerTriviaQuestion}
        updateWheelField={updateWheelField}
        useImageAsBlankBoardBackground={useImageAsBlankBoardBackground}
        addCompositionControl={addCompositionControl}
        TRIVIA_CONFIG={TRIVIA_CONFIG}
        triviaConfig={triviaConfig}
        selectedAssetIndex={selectedAssetIndex}
        BackgroundDestination={BackgroundDestination}
        ccssEntitled={ccssEntitled}
        openCityCrimeScene={ccssBuilder.openCityCrimeScene}
      />}
    </div>}
  
    {showAssetComposer && <AssetComposer assets={project.assets} compositions={project.compositions || []} initial={editingComposition} onSave={saveComposition} onClose={() => setShowAssetComposer(false)} />}
    {editingAssetIndex !== null && project.assets[editingAssetIndex] && <MediaEditor asset={project.assets[editingAssetIndex]} onClose={() => setEditingAssetIndex(null)} onSave={next => saveAssetEdits(editingAssetIndex, next)} onSaveAsNew={async next => { await saveAssetAsNew(next); }} />}
    {confirmingProjectDelete && <ConfirmDialog title="Move project to Trash?" message={`Move "${project.name}" to Trash? It disappears from your library and stops publishing, but nothing is erased — you can restore it from Trash in the project library, or delete it forever there.`} confirmLabel="Move to Trash" danger onConfirm={() => { setConfirmingProjectDelete(false); void doDeleteProject(); }} onCancel={() => setConfirmingProjectDelete(false)} />}
    {assetPendingDelete && <ConfirmDialog title="Delete this asset?" message={`Delete "${assetPendingDelete.asset.name}" from this project?${project.assets.filter(item => assetKey(item) === assetKey(assetPendingDelete.asset)).length > 1 ? " This removes one copy — the other copy of this file stays in your library." : ""}`} confirmLabel="Delete asset" danger onConfirm={() => { const pending = assetPendingDelete; setAssetPendingDelete(null); void doDeleteAsset(pending); }} onCancel={() => setAssetPendingDelete(null)} />}
    {toolPendingDelete && <ConfirmDialog title="Delete this tool?" message={`Delete "${toolPendingDelete.name}" from this project? The tool is removed along with its dashboard buttons and anything it placed on the overlay.${toolPendingDelete.type === "question-card" ? " Its question list is a separate tool and is NOT deleted." : ""} Your media and assets are never deleted by this.`} confirmLabel="Delete tool" danger onConfirm={() => { const tool = toolPendingDelete; setToolPendingDelete(null); void doDeleteTool(tool); }} onCancel={() => setToolPendingDelete(null)} />}
    {confirmingClearChat && <ConfirmDialog title="Clear Jewel's conversation?" message="This removes every message in Jewel's chat for this project. The project itself — its assets, tools and settings — is not touched." confirmLabel="Clear chat" danger onConfirm={() => { setConfirmingClearChat(false); persist({ ...project, messages: [] }); }} onCancel={() => setConfirmingClearChat(false)} />}
    {messagePendingRemove !== null && project.messages[messagePendingRemove] && <ConfirmDialog title="Remove this message?" message="This removes just this one message from Jewel's chat for this project. Every other message stays exactly as it is, and the project itself — its assets, tools and settings — is not touched." confirmLabel="Remove message" danger onConfirm={() => { const index = messagePendingRemove; setMessagePendingRemove(null); persist({ ...project, messages: project.messages.filter((_, i) => i !== index) }); }} onCancel={() => setMessagePendingRemove(null)} />}
    {(showAssetComposer || editingAssetIndex !== null) && <div className="floating-ai"><button className="floating-ai-toggle" onClick={() => setChatDrawer(v => !v)} aria-expanded={chatDrawer}>✦ Ask AI about this edit</button>{chatDrawer && <section className="floating-ai-panel"><header><strong>AI Creative Director</strong><button onClick={() => setChatDrawer(false)} aria-label="Close chat">×</button></header><div className="floating-ai-messages">{project.messages.slice(-8).map((m,i)=><p key={i}><b>{m.role === "assistant" ? "AI" : "You"}</b><br/>{m.text}</p>)}{building&&<p>Working on your request…</p>}</div><form onSubmit={sendMessage}><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={jewelComposerEnter} placeholder="Describe the change you want…"/><button type="submit" disabled={building}>Send</button></form></section>}</div>}
    {listEditorId&&listEditorTool&&<dialog ref={listDialog} className="card-creation-dialog" aria-label="List and card creator" onCancel={()=>{setListEditorId("");setListDraft(null);}}><button type="button" onClick={()=>{listDialog.current?.close();setListEditorId("");setListDraft(null);}}>Close list creator</button><CardListEditor key={listEditorId} project={project} tool={listEditorTool} onSave={next=>{const current=projectRef.current||project;persist({...current,gameTools:current.gameTools.some(t=>t.id===next.id)?current.gameTools.map(t=>t.id===next.id?next:t):[...current.gameTools,next]});}}/></dialog>}
    {newCardEditorId&&cardEditorTool&&<dialog ref={newCardDialog} className="card-creation-dialog" aria-label="Card designer" onCancel={()=>{setNewCardEditorId("");setCardDraft(null);}}><button type="button" className="outline-btn" onClick={()=>{newCardDialog.current?.close();setNewCardEditorId("");setCardDraft(null);}}>Close card editor</button><p role="status">Follow the steps below to customize your card, then save your changes.</p><QuestionCardEditor key={newCardEditorId} project={project} tool={cardEditorTool} deferSave={!project.gameTools.some(t=>t.id===newCardEditorId)} onSave={next=>{const current=projectRef.current||project;const exists=current.gameTools.some(t=>t.id===next.id);persist(exists?{...current,gameTools:current.gameTools.map(t=>t.id===next.id?next:t)}:{...current,gameTools:[...current.gameTools,next],controls:[...current.controls,...(cardDraft&&cardDraft.tool.id===next.id?cardDraft.controls.filter(c=>!current.controls.some(x=>x.id===c.id)):[])]});if(!exists)setAssetStatus(next.type==='blank-card'?'Blank card created. Customize it in the editor.':'Question and answer cards created. Choose their question pool and customize their appearance.');}}/></dialog>}
  </main>;
}


function BackgroundDestination({project,asset,onChange}:{project:Project;asset:ProjectAsset;onChange:(p:Project)=>void}){
 const [destination,setDestination]=useState(''),[target,setTarget]=useState(''),[saved,setSaved]=useState(false);
 const cards=project.gameTools.filter(t=>t.enabled&&(destination==='blank'?t.type==='blank-card':t.type==='question-card'));
 const key=asset.storageKey||asset.name;
 function apply(){if(destination==='overlay'){onChange({...project,assets:project.assets.map(a=>a===asset?{...a,inProject:true,inOverlayBuild:true,role:'background'}:a.role==='background'?{...a,inOverlayBuild:false}:a)});}else if(destination==='later'){onChange(project);}else if(target){const cardKey=destination==='answer'?'answerCard':'questionCard';onChange({...project,gameTools:project.gameTools.map(t=>t.id===target?{...t,config:{...t.config,[cardKey]:{...((t.config[cardKey]||{}) as Record<string,unknown>),backgroundKey:key}}}:t)});}else{const cardKey=destination==='answer'?'answerCard':'questionCard';const reuse=destination==='blank'?undefined:project.gameTools.find(t=>t.type==='question-card');if(reuse)onChange({...project,gameTools:project.gameTools.map(t=>t.id===reuse.id?{...t,config:{...t.config,[cardKey]:{...((t.config[cardKey]||{}) as Record<string,unknown>),backgroundKey:key}}}:t)});else onChange(createCardSystem(project,key,destination as 'question'|'answer'|'blank'));}setSaved(true);}
 return <div className="background-destination"><h3>Where would you like to use this background?</h3><label>Use background for<select value={destination} onChange={e=>{setDestination(e.target.value);setTarget('');setSaved(false);}}><option value="">Choose a destination</option>{isImage(asset)&&<><option value="question">Question card</option><option value="answer">Answer card</option><option value="blank">Blank card</option></>}<option value="overlay">Overlay background</option><option value="later">Save for later in asset library</option></select></label>{['question','answer','blank'].includes(destination)&&<label>Apply to card<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Create a new card</option>{cards.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}<button type="button" disabled={!destination} onClick={apply}>Use background</button>{saved&&<span role="status">Saved. Customize card text in its design controls below; this background can be reused.</span>}</div>;
}
