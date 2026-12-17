"use client";

import type { ReactNode } from "react";
import type { Project, ProjectAsset } from "../lib/project";
import YourShow from "./YourShow";
import "./gameshow-workshop.css";
import "./game-night-stage.css";

/**
 * The Game Night Imagine & Create stage (2026-12-12/13 ruling).
 *
 * Jessica's ruling: the Imagine and Create page holds ONLY three
 * things — the space to type the title, the space to type the
 * idea/theme, and the Jewel chat. Nothing else on this page. The
 * wand-scene doorway, the example asks, the game workbench, the
 * seven-games shelf, the library door, and the in-page library
 * are all gone from here; everything else happens by talking to
 * Jewel, and built work lands in the Library drawer.
 */

/** The stage-0 doors the page hands in (same shape as the
 *  GameNightDoors type where the workbench lives, inlined here so
 *  this stage no longer imports that component). Unused on Create
 *  now that the workbench and library live elsewhere — kept in the
 *  props so the page's call signature is unchanged. */
type GameNightDoors = {
  openListEditor: (toolId: string) => void;
  openBoardDesigner: (toolId: string) => void;
  openMediaEditor: (assetIndex: number) => void;
  upload: () => void;
  /** Ask the page to delete one stored asset (the page confirms first,
   *  then runs its normal asset-deletion path). The index names the
   *  exact copy when the caller has it: two copies of one file share
   *  a key, so a key alone would delete the first copy. */
  deleteAsset: (asset: ProjectAsset, index?: number) => void;
};

type StageProps = {
  project: Project;
  jewelPanel?: ReactNode;
  /** Stepping into Jewel through the wand scene: the page reveals
   *  her conversation if it was hidden and lands on her input. */
  onEnterJewel: () => void;
  onAskJewel: (text: string) => void;
  doors: GameNightDoors;
  onSaveProject: (project: Project) => void;
};

export default function GameNightStage({ project, jewelPanel, onSaveProject }: StageProps) {
  return (
    <section className="gsw gsw-stage gn-stage" aria-label="Imagine and Create — your game night, built with Jewel">
      <YourShow key={project.id} project={project} onSaveProject={onSaveProject} />
      {jewelPanel}
    </section>
  );
}
