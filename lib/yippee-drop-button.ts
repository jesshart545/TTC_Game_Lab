// The Yippee Ki Yay drop button — plays the three-strikes drop clip.
//
// Jessica locked this (2026-12-17 02:35 CST, 2026-12-19 17:18-17:20
// CST): the dashboard needs a button that plays the video clip of
// the Yippee-Ki-Yay fall from the Die Hard movie — the guy falling
// from the large skyscraper — anytime one of the teams gets three
// strikes. One press plays the entire clip all the way through one
// time, full-screen on the overlay, then it hides automatically and
// the overlay reverts back to the original background. It is a
// MANUAL host press when a team hits 3 strikes — never an automatic
// trigger.
//
// The clip is the second video in the Library:
// yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4. The button
// that played it ("Yippee Ki Yay", press 1 play / press 2 remove,
// verified working in staging 2026-12-17 03:12 CST) was a sequence
// tied to the YouTube clip card by 2026-12-18 and renamed "Clip
// Card" by PR #304 — so no control plays the drop clip anymore.
// This seed mints the button back, wired to the clip.
//
// How it plays (no new playback code): a plain asset.show control
// creates a MediaRun (components/RuntimeActionLayers): the video
// plays with autoPlay and onEnded removes the run, so it plays
// once and hides by itself. A control with no overlayResult renders
// at inset: 0 — full screen. A composition plays the same way
// (CompositionPlayer onEnd removes the run), but a composition
// defaults to 70x60 at (15,20), so a composition run needs an
// explicit full-screen overlayResult to fill the overlay.
// Gated on the Yippee project only — any other project is left
// untouched, because nothing appears on a dashboard or overlay
// until the user puts it there from the Library. Idempotent: a
// document with a control already wired to the drop clip is
// unchanged, never duplicated.

import { mediaKind } from './board-design';
import { originalFileName } from './published-assets';
import { YIPPEE_KI_YAY_PROJECT_ID } from './project';
import type { AssetComposition, OverlayResult, Project, ProjectAsset, ProjectEvent } from './project';

/** The drop clip's file name as uploaded to the Library: the
 *  second video in the Library, the three-strikes video. */
export const YIPPEE_DROP_CLIP_FILE = 'yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4';

/** The dashboard button's label, in Jessica's words (2026-12-19
 *  17:18 CST: "the play yippee-ki-yay drop button"). */
export const YIPPEE_DROP_BUTTON_LABEL = 'Play Yippee-Ki-Yay Drop';

/** Stored on the control; the dashboards don't print it — the
 *  button shows its title only (Jessica, 2026-12-19 17:26 CST). */
export const YIPPEE_DROP_BUTTON_DETAIL = 'Plays the Yippee-Ki-Yay drop clip once, full-screen; hides automatically when it ends.';

const norm = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const DROP_LABEL_NORM = norm(YIPPEE_DROP_BUTTON_LABEL);

/** Whether a name or storage key identifies the drop clip by
 *  content, not by exact file name: the three-strikes marker, or
 *  'drop' together with 'yippee'. Case-insensitive, substring.
 *  The stored record may be a renamed or re-uploaded copy, so
 *  the exact file name alone cannot be trusted. */
function dropClipNameMatch(value: string): boolean {
  const v = (value || '').toLowerCase();
  if (!v) return false;
  if (v.includes('three-strikes') || v.includes('three strikes')) return true;
  return v.includes('drop') && v.includes('yippee');
}

/** Full-screen placement for a composition run, so the drop clip
 *  fills the overlay instead of the 70x60 default. An asset run
 *  needs none — with no overlayResult it renders at inset: 0. */
const DROP_FULLSCREEN: OverlayResult = { x: 0, y: 0, width: 100, height: 100, entrance: 'fade', exit: 'fade', entranceSeconds: .3, exitSeconds: .3, layer: 20 };

/** Whether an asset is the drop clip: a video whose name, storage
 *  key, or original file name is the drop clip file, or whose name,
 *  storage key, or storage-key basename says three-strikes — or
 *  says 'drop' together with 'yippee'. */
function isDropClipAsset(asset: ProjectAsset): boolean {
  if (mediaKind(asset) !== 'video') return false;
  const file = YIPPEE_DROP_CLIP_FILE.toLowerCase();
  const name = (asset.name || '').toLowerCase();
  const key = (asset.storageKey || '').toLowerCase();
  if (name === file || key === file || originalFileName(asset.storageKey).toLowerCase() === file) return true;
  for (const value of [name, key, originalFileName(asset.storageKey).toLowerCase()]) {
    if (dropClipNameMatch(value)) return true;
  }
  return false;
}

/** Whether a composition is the drop clip: one of its clips is the
 *  drop clip file, or a clip's asset name, storage key, or
 *  storage-key basename says three-strikes — or says 'drop'
 *  together with 'yippee' — or its name says three-strikes. (The
 *  five cut scenes were all named "New Action Package", so a name
 *  match alone cannot tell them apart — the clip content is the
 *  match.) */
function isDropClipComposition(comp: AssetComposition): boolean {
  const file = YIPPEE_DROP_CLIP_FILE.toLowerCase();
  for (const clip of comp.clips || []) {
    const assetName = (clip.assetName || '').toLowerCase();
    const storageKey = (clip.storageKey || '').toLowerCase();
    if (assetName === file || storageKey === file || originalFileName(clip.storageKey).toLowerCase() === file) return true;
    for (const value of [assetName, storageKey, originalFileName(clip.storageKey).toLowerCase()]) {
      if (dropClipNameMatch(value)) return true;
    }
  }
  const name = (comp.name || '').toLowerCase();
  return dropClipNameMatch(name);
}

export type YippeeDropTarget =
  | { kind: 'asset'; key: string }
  | { kind: 'composition'; id: string };

/** The drop clip in this project, if it is here: the plain video
 *  asset first (the direct wiring — the Dec 17 working button
 *  played the video clip itself), else a composition wrapping it.
 *  An asset only counts when it has a storageKey or url to play.
 *  A composition counts whether or not it is marked inProject —
 *  the five cut scenes were never marked that way (a dashboard
 *  button is what requires inProject, and the scenes have no
 *  dashboard buttons; new scenes default to inProject: false),
 *  so requiring it would hide the clip the seed is looking for.
 *  The NEWEST matching asset wins: a re-uploaded clip is appended
 *  after the old one, and the button must follow the newest copy —
 *  taking the first match would keep pointing at the superseded
 *  clip (Jessica, 2026-12-20: the drop clip is replaced by a new
 *  file, and the old copy stays in the Library until she removes
 *  it). */
export function findYippeeDropClip(project: Project): YippeeDropTarget | null {
  const assets = project.assets || [];
  for (let i = assets.length - 1; i >= 0; i--) {
    const asset = assets[i];
    if ((asset.url || asset.storageKey) && isDropClipAsset(asset)) return { kind: 'asset', key: asset.storageKey || asset.name };
  }
  const comp = (project.compositions || []).find(c => isDropClipComposition(c));
  if (comp) return { kind: 'composition', id: comp.id };
  return null;
}

function dropAction(target: YippeeDropTarget): string {
  return target.kind === 'asset' ? `asset.show.${target.key}` : `composition.play.${target.id}`;
}

/** The control as the seed mints it, wired to the drop clip. */
function mintedControl(target: YippeeDropTarget): ProjectEvent {
  const control: ProjectEvent = {
    id: crypto.randomUUID(),
    label: YIPPEE_DROP_BUTTON_LABEL,
    action: dropAction(target),
    detail: YIPPEE_DROP_BUTTON_DETAIL,
    titleOnly: true,
    toolIds: [],
  };
  if (target.kind === 'composition') {
    control.compositionId = target.id;
    control.overlayResult = { ...DROP_FULLSCREEN };
  }
  return control;
}

/** Seed the Yippee Ki Yay drop button. Returns the same project
 *  reference when nothing changes, so callers can tell (by
 *  reference) whether a save-back is needed. */
export function seedYippeeDropButton(project: Project): Project {
  if (!project || project.id !== YIPPEE_KI_YAY_PROJECT_ID) return project;
  const target = findYippeeDropClip(project);
  if (!target) return project;
  const action = dropAction(target);
  const controls = [...(project.controls || [])];
  let changed = false;
  // A VISIBLE control already wired to the drop clip stands —
  // whatever its label. Only its title-only flag is repaired, so
  // the button shows its title only. A HIDDEN sequenceOnly
  // step-target wired to the clip does NOT count — it is not a
  // dashboard button, and letting it block minting would leave
  // the host with no button at all. A stale duplicate carrying
  // the drop label but a different action comes out, so there is
  // one button, never two.
  const wired = controls.find(c => !c.sequenceOnly && c.action === action);
  if (wired) {
    let kept = wired;
    if (!wired.titleOnly) {
      kept = { ...wired, titleOnly: true };
      controls[controls.indexOf(wired)] = kept;
      changed = true;
    }
    for (let i = controls.length - 1; i >= 0; i--) {
      const c = controls[i];
      if (c !== kept && !c.sequenceOnly && norm(c.label || '') === DROP_LABEL_NORM) {
        controls.splice(i, 1);
        changed = true;
      }
    }
    if (!changed) return project;
    return { ...project, controls };
  }
  // No control wired to the clip yet. A control carrying the drop
  // label but a stale action (the clip was re-uploaded under a new
  // storage key) is re-pointed at the clip instead of minting a
  // second button — same id, so dashboard references survive.
  const stale = controls.find(c => !c.sequenceOnly && norm(c.label || '') === DROP_LABEL_NORM);
  if (stale) {
    const next: ProjectEvent = {
      ...stale,
      action,
      detail: YIPPEE_DROP_BUTTON_DETAIL,
      titleOnly: true,
      toolIds: [],
    };
    if (target.kind === 'composition') {
      next.compositionId = target.id;
      next.overlayResult = { ...DROP_FULLSCREEN };
    } else {
      delete next.compositionId;
      delete next.overlayResult;
    }
    controls[controls.indexOf(stale)] = next;
    changed = true;
    for (let i = controls.length - 1; i >= 0; i--) {
      const c = controls[i];
      if (c !== next && !c.sequenceOnly && norm(c.label || '') === DROP_LABEL_NORM) {
        controls.splice(i, 1);
        changed = true;
      }
    }
    return { ...project, controls };
  }
  controls.push(mintedControl(target));
  return { ...project, controls };
}
