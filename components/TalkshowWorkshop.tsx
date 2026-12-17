"use client";

import type { Project, ProjectAsset } from "../lib/project";
import { TALK_CREATIVITY_BANNER } from "../lib/talkshow-path";
import JewelAvatar from "./JewelAvatar";
import { type WorkflowEvaluation } from "../lib/workflow-progress";
import "./gameshow-workshop.css";
import "./talkshow-workshop.css";

/**
 * Shared Talk Show / Classroom workshop types: the doors the stage
 * calls and the props it passes. The step screens themselves live in
 * TalkshowStage (the workshop shell that used to render them was
 * removed as dead code, 2026-12-12 — the stage renders the areas).
 */

/** The creative-liberty banner, kept exactly as it stood in the legacy
 * workshop: it never stands on a Game Night page. The workshop default
 * that rendered it was removed as unrendered; the banner itself is
 * untouched, pending Jessica's ruling on its authorization. */
export function LibertyBanner({ project }: { project: Project }) {
  return (
    <>
      {project.kind !== "multiplayer" && (
        <div className="gsw-liberty">
          <JewelAvatar size={58} />
          <div>
            <div className="gsw-lkick gsw-display">✦ Your creative liberty</div>
            <div className="gsw-ltext">{TALK_CREATIVITY_BANNER}</div>
          </div>
          <div className="gsw-lwand" aria-hidden="true">🪄</div>
        </div>
      )}
    </>
  );
}

export type TalkshowDoors = {
  /** Upload media for the Media area (the plain project upload). */
  uploadMedia: () => void;
  /** Ask Jewel to stage a saved backdrop: the tile fills her input and
   *  the creator sends it — nothing is placed from Create (Jessica,
   *  2026-12-12: no staging in Imagine and Create). */
  askJewelToStage: (assetKey: string, assetName: string) => void;
  openMediaEditor: (assetIndex: number) => void;
  openListEditor: (toolId: string) => void;
  openCardEditor: (toolId: string) => void;
  /** The Workshop's own question-card creation flow (editor opens). */
  createQuizCards: () => void;
  /** Add the YouTube tool through the existing tool-template flow. */
  addYoutube: () => void;
  openComposer: () => void;
  showSavedWork: () => void;
  /** Ask the page to delete one stored asset (the page confirms first,
   *  then runs its normal asset-deletion path). The index names the
   *  exact copy when the caller has it: two copies of one file share
   *  a key, so a key alone would delete the first copy. */
  deleteAsset: (asset: ProjectAsset, index?: number) => void;
};

export type TalkshowWorkshopProps = {
  project: Project;
  workflow: WorkflowEvaluation;
  activeStep: string;
  onNavigateStep: (stage: number, stepId?: string) => void;
  onAskJewel: (text: string) => void;
  onOpenJewel: () => void;
  /** The page's normal save path — the theme box, the prompt layer, the
   *  hand-arranged deck, and skips are the creator's own writes. */
  onSaveProject: (project: Project) => void;
  /** Record a skip on an optional area (counts as complete). */
  onSkipStep?: (stepId: string) => void;
  doors: TalkshowDoors;
};
