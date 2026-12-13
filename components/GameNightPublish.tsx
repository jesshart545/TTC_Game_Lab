"use client";

import type { ReactNode } from "react";
import type { Project } from "../lib/project";
import { buildReadiness, publishReviewSummary } from "../lib/build-readiness";
import GameNightShare from "./GameNightShare";
import "./gameshow-workshop.css";
import "./game-night-stage.css";

/**
 * Game Night step 2 — Publish & Share (kind purity, Jessica, 2026-12-12).
 *
 * A game night's third stage is NOT the shared livestream publish flow:
 * there is no overlay, no dashboard, no rehearsal, no TikTok LIVE Studio,
 * and nothing ever "goes live". What this view holds instead is the same
 * publish surface Set the Stage already shows — readiness in plain words,
 * the site's real Publish action, and once published, the GameNightShare
 * panel (play link + QR code). Testing means playing the real game, and
 * that lives in Set the Stage, so this view points back there in one line.
 */

type Props = {
  project: Project;
  jewelPanel?: ReactNode;
  /** The page's own publish action — the same one Jewel runs. */
  onPublish: () => void;
  publishing: boolean;
  publishOutcome?: string | null;
};

export default function GameNightPublish({ project, jewelPanel, onPublish, publishing, publishOutcome }: Props) {
  const published = Boolean(project.publishedSnapshot);
  const issues = buildReadiness(project);
  const review = publishReviewSummary(project, issues);
  return (
    <section className="gsw gsw-stage gn-stage" aria-label="Publish and Share — publish your game and share the play link">
      {jewelPanel}

      <div className="gn-publish">
        <h2>Publish &amp; share</h2>
        <p>When your game plays the way you want it, publish it — then share one link and your friends are in. You play along as one of the players; the game runs itself.</p>
        {!review.titleOk && <p>Your game still needs its real name — rename it at the top of this page, and it is ready to go out under that name.</p>}
        {issues.map(issue => <p key={issue.id}>{issue.message}</p>)}
        {review.checksOut && <p className="gn-ready">✓ Everything checks out — your game is ready to publish.</p>}
        {publishOutcome && <p role="status">{publishOutcome}</p>}
        <button type="button" className="gn-publish-btn" onClick={onPublish} disabled={publishing}>
          {publishing ? "Publishing…" : published ? "Publish latest changes" : "Publish your game"}
        </button>
        {published && <GameNightShare projectId={project.id} published={published} />}
        <p>Want to test it first? Go back to Set the Stage — a game night is tested by playing the real game from its play link.</p>
      </div>
    </section>
  );
}
