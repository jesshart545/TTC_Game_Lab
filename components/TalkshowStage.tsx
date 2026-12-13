"use client";

import type { ReactNode } from "react";
import type { Project } from "../lib/project";
import type { WorkflowEvaluation } from "../lib/workflow-progress";
import type { TalkshowDoors } from "./TalkshowWorkshop";
import YourShow from "./YourShow";
import "./gameshow-workshop.css";
import "./talkshow-workshop.css";

/**
 * The Talk Show or Classroom stage (Jessica, 2026-12-12/13): the
 * Imagine and Create page (workflowStep 0) holds ONLY three things —
 * the space to type the title, the space to type the idea/theme,
 * and the Jewel chat. Nothing else on that page. The topic stages
 * (background, prompt, research, quiz, media, missed), their
 * demonstrations and shelves, the creativity banner,
 * the library door, and the Jewel wand doorway are all gone from
 * here: everything else happens by talking to Jewel, and the work
 * built with her lands in the Library drawer. The workflow model
 * itself is untouched, and TalkshowWorkshop / TalkshowSteps /
 * lib/talkshow-path still serve other views — this stage simply
 * stops rendering them on Create.
 */

type StageProps = {
  project: Project;
  doors: TalkshowDoors;
  onSaveProject: (project: Project) => void;
  /** The topic Jewel directed the creator to in her last navigate
   *  directive (e.g. "media" or "background", when she takes them
   *  to the shelf that holds what they asked about): when it names
   *  a talk topic, the stage surfaces THAT topic; otherwise the
   *  model's current topic stands. Only TalkshowStage reads it. */
  requestedTopic?: string | null;
  jewelPanel?: ReactNode;
  /** Stepping into Jewel through the wand scene: the page reveals
   *  her conversation if it was hidden and lands on her input. */
  onEnterJewel: () => void;
};

export default function TalkshowStage({ project, jewelPanel, onSaveProject }: StageProps & { workflow: WorkflowEvaluation }) {
  return (
    <section className="gsw" aria-label="Imagine and Create — your show, as Jewel builds it with you">
      <YourShow key={project.id} project={project} onSaveProject={onSaveProject} />
      {jewelPanel}
    </section>
  );
}
