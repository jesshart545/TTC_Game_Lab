// The Yippee Ki Yay base background — the looping backdrop video.
//
// Jessica (2026-12-20 00:36-00:45 CST, live test): when she removed
// the Would You Rather, instead of the overlay reverting to the
// basic/normal background, it brought up a trivia question. "The
// starting background the base background isnt being referred to as
// such" — the site was never meant to perform that way: she had
// always stated animated backgrounds were a thing, and if it was
// called when the initial staging occurred it should have
// registered it as the background.
//
// Root cause, verified read-only: there is no stored "starting
// background" field on the project. The ONLY stored designation is
// an asset's role === "background" plus placement — the overlay
// resolves its background as (the asset matching the session
// backgroundKey) OR (the first placed asset with role ===
// "background"). But videos are filed as role "video", not
// "background" (lib/asset-filing: "a video is a video"), and the
// Yippee background is a video — the looping Die Hard backdrop,
// the third video in the Library, "set as the overlay's backdrop,
// playing on a continual loop". Nothing ever labeled it as the
// background, and no Yippee heal seed designates one. So when
// nothing is drawn the overlay has no background to fall back to,
// and a stale showing card underneath (the trivia draw) surfaces
// instead — and while ANY card state is showing, the background
// stays hidden.
//
// This seed designates the looping backdrop video as the
// background — the registration the initial staging never did —
// so the overlay's existing bg resolution finds it on every load,
// draft and published, with no host press and no session key.
//
// Gated on the Yippee project only — any other project is left
// untouched, because nothing appears on a dashboard or overlay
// until the user puts it there from the Library. Idempotent: a
// document with a background already designated (placed) comes
// back unchanged, never duplicated.

import { assetPlaced, placedBackground } from './asset-filing';
import { mediaKind } from './board-design';
import { originalFileName } from './published-assets';
import { YIPPEE_KI_YAY_PROJECT_ID } from './project';
import { findYippeeDropClip, YIPPEE_DROP_CLIP_FILE } from './yippee-drop-button';
import type { Project, ProjectAsset } from './project';

/** The opening-sequence countdown clip's asset key, from the
 *  document itself: the Play countdown step-target control's
 *  action names the clip it plays (asset.play.<key>), so the
 *  exclusion follows the live wiring, not a guessed file name. */
function openerCountdownKey(project: Project): string | null {
  const control = (project.controls || []).find(c =>
    c.id === 'play-countdown' || (c.label || '').trim().toLowerCase() === 'play countdown');
  if (!control) return null;
  const action = control.action || '';
  for (const prefix of ['asset.play.', 'asset.show.']) {
    if (action.startsWith(prefix)) return action.slice(prefix.length);
  }
  return null;
}

/** Whether a name or storage key says this is the opening-sequence
 *  countdown clip: "GAME STARTING IN" — a countdown, or a game
 *  start. Case-insensitive, substring. The backdrop is a Die Hard
 *  city/explosion loop; its name never says either. */
function isCountdownClipAsset(asset: ProjectAsset): boolean {
  for (const value of [asset.name || '', asset.storageKey || '', originalFileName(asset.storageKey)]) {
    const v = value.toLowerCase();
    if (v.includes('countdown') || v.includes('game starting') || v.includes('game-starting')) return true;
  }
  return false;
}

/** The looping backdrop video in this project, if it is here: the
 *  video asset that is neither the opening-sequence countdown clip
 *  nor the drop clip. The drop exclusion follows findYippeeDropClip
 *  (so a renamed or re-uploaded drop clip still counts) plus the
 *  exact drop file name; the countdown exclusion follows the Play
 *  countdown control's wiring plus the countdown/game-starting
 *  name markers. A candidate needs a url or storageKey — the
 *  overlay can only render a video it has an address for. The
 *  backdrop was staged on the overlay at the initial staging, so a
 *  placed candidate is the backdrop over an unplaced one. */
export function findYippeeBackdropVideo(project: Project): ProjectAsset | undefined {
  const videos = (project.assets || []).filter(a => mediaKind(a) === 'video' && (a.url || a.storageKey));
  const drop = findYippeeDropClip(project);
  const dropKey = drop && drop.kind === 'asset' ? drop.key : null;
  const countdownKey = openerCountdownKey(project);
  const dropFile = YIPPEE_DROP_CLIP_FILE.toLowerCase();
  const isExcluded = (asset: ProjectAsset): boolean => {
    const key = asset.storageKey || asset.name;
    if (dropKey && (key === dropKey || asset.name === dropKey || asset.storageKey === dropKey)) return true;
    for (const value of [(asset.name || '').toLowerCase(), (asset.storageKey || '').toLowerCase(), originalFileName(asset.storageKey).toLowerCase()]) {
      if (value === dropFile) return true;
    }
    if (countdownKey && (key === countdownKey || asset.name === countdownKey || asset.storageKey === countdownKey)) return true;
    if (isCountdownClipAsset(asset)) return true;
    return false;
  };
  const candidates = videos.filter(a => !isExcluded(a));
  return candidates.find(a => assetPlaced(a)) || candidates[0];
}

/** Seed the Yippee Ki Yay base background. Returns the same project
 *  reference when nothing changes, so callers can tell (by
 *  reference) whether a save-back is needed. */
export function seedYippeeBackground(project: Project): Project {
  if (!project || project.id !== YIPPEE_KI_YAY_PROJECT_ID) return project;
  const assets = project.assets || [];
  // A placed background already stands — the base background is
  // designated, and a creator's designation is never touched.
  if (placedBackground(project)) return project;
  const next = [...assets];
  // A background-role asset that is not placed yet: place it — the
  // designation stands, only the placement is missing. (A placed
  // one cannot reach here: placedBackground would have found it.)
  const designated = next.find(a => a.role === 'background');
  if (designated) {
    next[next.indexOf(designated)] = { ...designated, inProject: true, inOverlayBuild: true };
    return { ...project, assets: next };
  }
  // No background designated: the looping backdrop video is the
  // video that is neither the opening-sequence countdown nor the
  // drop clip. Designate it — the registration the initial
  // staging never did.
  const backdrop = findYippeeBackdropVideo(project);
  if (!backdrop) return project;
  next[next.indexOf(backdrop)] = { ...backdrop, role: 'background', inProject: true, inOverlayBuild: true };
  return { ...project, assets: next };
}
