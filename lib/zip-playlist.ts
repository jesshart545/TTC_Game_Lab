/**
 * Zip import planning. Originally (owner request, 2026-11-08) a .zip
 * of songs became a playlist pool, and everything that was not audio
 * was skipped — which meant a zip of videos or pictures added
 * nothing at all. The owner's locked spec (2026-12-03, re-reported
 * 2026-12-11) widened it: import accepts ANY zip, every media kind
 * the site accepts as a single upload (audio, video, images — the
 * UPLOAD_ACCEPT list in lib/upload-caption) comes out of it, and at
 * upload time the creator is prompted to choose whether the
 * contents land as ONE pool holding everything inside or as
 * INDIVIDUAL files in their library. Nothing silent, nothing
 * assumed. A song zip the creator puts in one pool is still the
 * playable playlist it always was.
 *
 * This module is the pure half of that flow: given the entry paths
 * inside a zip it decides which entries are media, of what kind, in
 * what order they land, what the skipped files count to by kind,
 * and what the pool is called. The browser glue (fflate unzip, the
 * prompt, the uploads) lives in the project page, so everything
 * here is unit-testable without a browser or a zip file.
 */

/** Audio file extensions accepted as playlist tracks, mapped to the
 * MIME type the stored asset carries (the type is what files an
 * upload into the library's audio folders). */
export const ZIP_AUDIO_MIME_BY_EXTENSION: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/opus",
  flac: "audio/flac",
  webm: "audio/webm",
};

/** Video file extensions accepted from a zip, mapped to MIME type.
 * "webm" is deliberately NOT here: it already lives in the audio map
 * above (an audio .webm was a playlist track before video zips
 * existed), and a name alone cannot tell an audio webm from a video
 * one — the existing behavior wins. */
export const ZIP_VIDEO_MIME_BY_EXTENSION: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  ogv: "video/ogg",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
  "3gp": "video/3gpp",
  wmv: "video/x-ms-wmv",
};

/** Image file extensions accepted from a zip, mapped to MIME type. */
export const ZIP_IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  ico: "image/x-icon",
  tif: "image/tiff",
  tiff: "image/tiff",
  heic: "image/heic",
  heif: "image/heif",
};

/** The media kinds a zip import carries — the same kinds a single
 * upload accepts (image/*, video/*, audio/*). A .txt is accepted as
 * a single upload only as a trivia-question list, never stored as a
 * media asset, so a text file inside a zip is skipped and reported,
 * not filed. */
export type ZipMediaKind = "audio" | "video" | "image";

const trackNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** The file name at the end of a zip entry path ("Album/01 Song.mp3" → "01 Song.mp3"). */
export function zipEntryBaseName(entryPath: string): string {
  const normalized = String(entryPath || "").replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

/** Directory entries carry no bytes and are never tracks. */
export function isZipDirectoryEntry(entryPath: string): boolean {
  return String(entryPath || "").endsWith("/");
}

/**
 * Hidden/system junk a zip picks up from the computer that made it:
 * macOS __MACOSX folders and AppleDouble "._" files, and dotfiles
 * such as .DS_Store. Junk is ignored entirely — it is not user
 * content, so it never counts as a skipped file either.
 */
export function isZipJunkEntry(entryPath: string): boolean {
  const segments = String(entryPath || "").replace(/\\/g, "/").split("/");
  if (segments.some(segment => segment === "__MACOSX")) return true;
  return zipEntryBaseName(entryPath).startsWith(".");
}

/** The lowercased extension of an entry's file name, or "" when it has none. */
export function zipEntryExtension(entryPath: string): string {
  const base = zipEntryBaseName(entryPath);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** The MIME type for an audio file name, or "" when it is not an accepted audio file. */
export function audioMimeTypeForName(name: string): string {
  return ZIP_AUDIO_MIME_BY_EXTENSION[zipEntryExtension(name)] || "";
}

/** True when the zip entry is a song: a real file, not junk, with an audio extension. */
export function isAudioZipEntry(entryPath: string): boolean {
  if (isZipDirectoryEntry(entryPath) || isZipJunkEntry(entryPath)) return false;
  return Boolean(audioMimeTypeForName(entryPath));
}

/**
 * Natural ordering for track names: compare by file name with
 * numeric collation, so "Track 2" sorts before "Track 10"; the full
 * entry path breaks ties between folders holding the same name.
 */
export function compareZipEntries(a: string, b: string): number {
  const byName = trackNameCollator.compare(zipEntryBaseName(a), zipEntryBaseName(b));
  return byName !== 0 ? byName : trackNameCollator.compare(a, b);
}

export type ZipPlaylistPlan = {
  /** Audio entry paths, in playlist (natural name) order. */
  tracks: string[];
  /** Real files that were left out because they are not audio. Junk and folders are not counted. */
  skipped: number;
};

/** Sort a zip's entries into the playlist: the audio tracks in order, plus the non-audio file count. */
export function planZipPlaylist(entryPaths: readonly string[]): ZipPlaylistPlan {
  const files = entryPaths.filter(path => !isZipDirectoryEntry(path) && !isZipJunkEntry(path));
  const tracks = files.filter(path => isAudioZipEntry(path)).sort(compareZipEntries);
  return { tracks, skipped: files.length - tracks.length };
}

/** The media kind of a file name, or "" when it is not media the site accepts. */
export function zipMediaKindForName(name: string): ZipMediaKind | "" {
  const extension = zipEntryExtension(name);
  if (ZIP_AUDIO_MIME_BY_EXTENSION[extension]) return "audio";
  if (ZIP_VIDEO_MIME_BY_EXTENSION[extension]) return "video";
  if (ZIP_IMAGE_MIME_BY_EXTENSION[extension]) return "image";
  return "";
}

/** The MIME type a zip entry is stored with (the type is what files
 * it into the library's folders), or "" when it is not accepted media. */
export function zipMimeTypeForName(name: string): string {
  const extension = zipEntryExtension(name);
  return ZIP_AUDIO_MIME_BY_EXTENSION[extension]
    || ZIP_VIDEO_MIME_BY_EXTENSION[extension]
    || ZIP_IMAGE_MIME_BY_EXTENSION[extension]
    || "";
}

export type ZipImportEntry = {
  /** The entry's full path inside the zip. */
  path: string;
  /** The file name the asset lands with (the path's last segment). */
  name: string;
  kind: ZipMediaKind;
  mimeType: string;
};

export type ZipSkippedEntry = {
  name: string;
  /** Plain-words kind for the completion report: "text file",
   * "zip file" (a zip inside a zip is not unpacked), or "other file". */
  kindLabel: string;
};

export type ZipImportPlan = {
  /** Accepted media entries, in natural name order. */
  entries: ZipImportEntry[];
  /** How many accepted entries of each kind. */
  counts: Record<ZipMediaKind, number>;
  /** Real files left out because they are not accepted media.
   * Junk and folders are never counted here. */
  skipped: ZipSkippedEntry[];
};

function skippedKindLabel(name: string): string {
  const extension = zipEntryExtension(name);
  if (extension === "txt" || extension === "md") return "text file";
  if (extension === "zip") return "zip file";
  return "other file";
}

/**
 * Sort a zip's entries into the import: every accepted media file
 * (audio, video, image) in natural name order, counted by kind,
 * plus the real files that will be skipped, labelled by kind for
 * the completion report. Junk (__MACOSX, dotfiles) and folders are
 * ignored entirely, exactly as before.
 */
export function planZipImport(entryPaths: readonly string[]): ZipImportPlan {
  const files = entryPaths.filter(path => !isZipDirectoryEntry(path) && !isZipJunkEntry(path));
  const entries: ZipImportEntry[] = [];
  const skipped: ZipSkippedEntry[] = [];
  for (const path of files) {
    const kind = zipMediaKindForName(path);
    if (kind) entries.push({ path, name: zipEntryBaseName(path), kind, mimeType: zipMimeTypeForName(path) });
    else skipped.push({ name: zipEntryBaseName(path), kindLabel: skippedKindLabel(path) });
  }
  entries.sort((a, b) => compareZipEntries(a.path, b.path));
  const counts: Record<ZipMediaKind, number> = { audio: 0, video: 0, image: 0 };
  for (const entry of entries) counts[entry.kind] += 1;
  return { entries, counts, skipped };
}

const KIND_WORDS: Record<ZipMediaKind, [string, string]> = {
  audio: ["song", "songs"],
  video: ["video", "videos"],
  image: ["picture", "pictures"],
};

function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] || "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * What a zip holds, in plain words by kind — "3 songs, 2 videos and
 * 1 picture" — for the upload prompt and the completion report.
 * Empty string when the zip holds no accepted media.
 */
export function describeZipContents(counts: Record<ZipMediaKind, number>): string {
  const parts: string[] = [];
  for (const kind of ["audio", "video", "image"] as ZipMediaKind[]) {
    const count = counts[kind];
    if (count) parts.push(`${count} ${KIND_WORDS[kind][count === 1 ? 0 : 1]}`);
  }
  return joinWords(parts);
}

/**
 * What was skipped, in plain words by kind — "2 text files and 1
 * other file" — or "" when nothing was skipped.
 */
export function describeZipSkipped(skipped: readonly ZipSkippedEntry[]): string {
  const byLabel = new Map<string, number>();
  for (const entry of skipped) byLabel.set(entry.kindLabel, (byLabel.get(entry.kindLabel) || 0) + 1);
  const parts: string[] = [];
  for (const [label, count] of byLabel) parts.push(`${count} ${label}${count === 1 ? "" : "s"}`);
  return joinWords(parts);
}

/** True when a chosen file name is a zip archive. */
export function isZipFileName(name: string): boolean {
  return /\.zip$/i.test(zipEntryBaseName(String(name || "").trim()));
}

const MAX_POOL_NAME_LENGTH = 80;

/**
 * The pool name for a zip playlist: the zip's own name without the
 * .zip, de-duplicated against the pools a project already has the
 * way createAssetPool checks (trimmed, case-insensitive) — a second
 * "Road Trip.zip" becomes "Road Trip (2)", never an error.
 */
export function playlistPoolName(zipFileName: string, existingNames: readonly string[]): string {
  const base = zipEntryBaseName(String(zipFileName || "").trim()).replace(/\.zip$/i, "").trim() || "Playlist";
  const taken = new Set(existingNames.map(name => name.trim().toLowerCase()));
  const first = base.slice(0, MAX_POOL_NAME_LENGTH);
  if (!taken.has(first.toLowerCase())) return first;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, MAX_POOL_NAME_LENGTH - suffix.length) + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
