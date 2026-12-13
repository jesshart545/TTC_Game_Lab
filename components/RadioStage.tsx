"use client";

import type { ReactNode } from "react";
import type { Project } from "../lib/project";
import YourShow from "./YourShow";
import "./gameshow-workshop.css";
import "./game-night-stage.css";

/**
 * The Radio, DJ, or Karaoke Imagine & Create stage (2026-12-12/13 ruling).
 *
 * Jessica's ruling: the Imagine and Create page holds ONLY three
 * things — the space to type the title, the space to type the
 * idea/theme, and the Jewel chat. Nothing else on this page. The
 * wand-scene doorway, the branch heading, the example asks, and
 * the library door are all gone from here; everything else happens
 * by talking to Jewel, and built work lands in the Library drawer.
 */

type StageProps = {
  project: Project;
  jewelPanel?: ReactNode;
  /** Stepping into Jewel through the wand scene: the page reveals
   *  her conversation if it was hidden and lands on her input. */
  onEnterJewel: () => void;
  onAskJewel: (text: string) => void;
  doors: {
    /** The gold library door's target: the project's own library &
     *  uploads in the shared stage-0 area below (openSavedWorkshop). */
    showSavedWork: () => void;
  };
  onSaveProject: (project: Project) => void;
};

export default function RadioStage({ project, jewelPanel, onSaveProject }: StageProps) {
  return (
    <section className="gsw gsw-stage radio-stage" aria-label="Imagine and Create — your radio show, built with Jewel">
      <YourShow key={project.id} project={project} onSaveProject={onSaveProject} />
      {jewelPanel}
    </section>
  );
}
