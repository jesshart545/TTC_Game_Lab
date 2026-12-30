"use client";
import "./audio-page.css";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import LiveAudioOutputs from "../../../../components/LiveAudioOutputs";
import { loadPublishedProjectFromServer, type Project } from "../../../../lib/project";

/** A published game's audio page (Jessica, 2026-12-29): the overlay
 *  is silent by design, so every game gets this page alongside its
 *  dashboard and overlay links. It does ONE job — play the game's
 *  sound. The host opens it in a regular browser window, taps the
 *  one big button (the browser only allows sound after a tap on the
 *  page itself), and points their streaming software at this
 *  window's sound. No game visuals, no game controls: volume and
 *  every control stay on the dashboard, exactly as always. The link
 *  is just the game's address plus /audio — it carries no key and
 *  nothing about it can rotate, so it can never go dead. */
export default function PublishedAudioPage() {
  const { slug } = useParams<{ slug: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const published = await loadPublishedProjectFromServer(slug);
        if (!cancelled) setProject(published || null);
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Could not load the published experience.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  if (!project) return <main className="published-audio-page"><p role="status">{loading ? "Loading…" : loadError || "Project not published."}</p></main>;
  return (
    <main className="published-audio-page">
      <small>TTCGameLab · GAME SOUND</small>
      <h1>{project.name}</h1>
      {!soundOn ? (
        <>
          <p>This page plays all of the sound for this game — the sound board, the music, the clips, everything. Your overlay stays silent; this page is where the sound comes from.</p>
          <button type="button" className="audio-sound-on" onClick={() => setSoundOn(true)}>Tap to turn sound on</button>
          <p>Tap the button, keep this page open in its own browser window during your show, and let your streaming software hear this window. Run the game from your dashboard, just like always.</p>
        </>
      ) : (
        <>
          <p role="status" className="audio-on-status">Sound is on. Keep this page open during your show — every sound your dashboard calls for plays here.</p>
          <LiveAudioOutputs slug={slug} project={project} />
        </>
      )}
    </main>
  );
}
