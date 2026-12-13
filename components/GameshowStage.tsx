"use client";

import type { ReactNode } from "react";
import type { Project } from "../lib/project";
import type { WorkflowEvaluation } from "../lib/workflow-progress";
import type { GameshowDoors } from "./GameshowWorkshop";
import YourShow from "./YourShow";
import "./gameshow-workshop.css";

/**
 * The Gameshow Imagine and Create stage (Jessica, 2026-12-12/13):
 * the page holds ONLY the user's two inputs and Jewel's
 * conversation — the title and the theme in the "Your show" block,
 * then Jewel's chat panel. Nothing else: no ready-made shows, no
 * liberty banner, no media demos or shelves, no trivia/board/tool/
 * scenes/toolbox areas, no library door (the top bar's Library
 * button opens the library). The workflow model is untouched: it
 * still records what is actually in the project, and Jewel's
 * check-offs still come from what is actually built — only its
 * page furniture is gone. Title first, idea right below it, then
 * straight into the chat with Jewel, per the locked creation-flow
 * spec. Everything built goes in the library; the next screen
 * after the chat is the library.
 */

type StageProps = {
  project: Project;
  workflow: WorkflowEvaluation;
  /** The area Jewel directed the creator to in her last navigate
   *  directive — kept in the type so the page's call site does not
   *  change; the stage no longer renders per-area furniture. */
  requestedArea?: string | null;
  onNavigateStep: (stage: number, stepId?: string) => void;
  onAskJewel: (text: string) => void;
  onOpenJewel: () => void;
  doors: GameshowDoors;
  ccssEntitled: boolean;
  jewelPanel?: ReactNode;
  /** Stepping into Jewel through the wand scene: kept in the type
   *  so the page's call site does not change; the doorway itself is
   *  gone — the chat panel stands open on this page. */
  onEnterJewel: () => void;
  /** The page's own save path, handed down so the user's two inputs
   *  can write through it. */
  onSaveProject: (project: Project) => void;
};

export default function GameshowStage(props: StageProps) {
  const { project, jewelPanel, onSaveProject } = props;
  return (
    <section className="gsw gsw-stage" aria-label="Imagine and Create — your show, as Jewel builds it with you">
      <YourShow key={project.id} project={project} onSaveProject={onSaveProject} />
      {jewelPanel}
    </section>
  );
}
