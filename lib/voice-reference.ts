import type { ProjectAsset } from "./project";
import { isAudio, isVideo } from "./workshop-libraries";

/**
 * The ONE resolution for a voice action's reference clip, shared by the
 * project-page executor (the clone guard and the transcript question)
 * and by generateAsset's reference hydration, so a clip resolves the
 * same way at every step of a clone request.
 *
 * Step one is the site's usual identity: the saved storageKey, or the
 * asset's full name, matched letter for letter — exactly how every
 * other saved reference on the site resolves.
 *
 * Step two exists because a creator names a clip the way a person
 * naturally would: Jewel hears "Voice 6" for the asset saved as
 * "I am so glad that you finally got — Voice 6". When no asset matches
 * exactly, a voice reference may still resolve to an audio or video
 * asset whose name ENDS with the supplied words as a distinct trailing
 * segment (the whole name, or a segment set off by a separator such as
 * the " — " the site's own saved names use), matched without regard to
 * case — but only when exactly ONE audio or video asset fits. Two fits
 * is a guess, and a guess is never made: the reference stays unresolved
 * and the caller keeps the behavior it has always had. The forgiving
 * step never reaches images or any other kind of asset, and it never
 * applies outside a voice reference.
 */
export function resolveVoiceReference(
  assets: readonly ProjectAsset[] | null | undefined,
  sourceKey: string | null | undefined,
): ProjectAsset | undefined {
  if (!sourceKey) return undefined;
  const list = assets || [];
  const exact = list.find(asset => (asset.storageKey || asset.name) === sourceKey);
  if (exact) return exact;
  const wanted = sourceKey.trim().toLowerCase();
  if (!wanted) return undefined;
  const matches = list.filter(asset => (isAudio(asset) || isVideo(asset)) && nameEndsWithTrailingSegment(asset.name || "", wanted));
  return matches.length === 1 ? matches[0] : undefined;
}

/** True when `name` ends with `wantedLower` (already lowercased) as a
 *  whole trailing segment: either the name IS the segment, or the
 *  character just before it is a separator rather than a letter or a
 *  digit, so "Voice 6" fits "… — Voice 6" but never "…Voice 6" glued
 *  onto a longer word, and never a fragment like "oice 6". */
function nameEndsWithTrailingSegment(name: string, wantedLower: string): boolean {
  const lower = name.toLowerCase();
  if (!lower.endsWith(wantedLower)) return false;
  if (lower.length === wantedLower.length) return true;
  const before = lower.charAt(lower.length - wantedLower.length - 1);
  return !/[a-z0-9]/.test(before);
}
