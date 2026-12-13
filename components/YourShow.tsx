"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Project } from "../lib/project";

/**
 * Your show — the user's two inputs (Jessica, 2026-12-12/13).
 *
 * The two things only the user can give — the show's title and its
 * theme, vibe, or subject — asked at creation, and kept here in one
 * compact block at the start of the work area. Her ruling: the
 * Imagine and Create page holds ONLY these two inputs and Jewel's
 * conversation — nothing else. So every kind's Create stage renders
 * this same block (moved here from GameshowStage, where it began):
 * title first, idea right below it, then straight into the chat
 * with Jewel. Exactly two inputs and nothing else: edits save on
 * blur or Enter through the page's own save path (onSaveProject),
 * writing the same two fields creation seeds — the project name
 * and gamePlan.theme — and preserving every other plan field. No
 * save button, no status text, no explanation.
 */
export default function YourShow({ project, onSaveProject }: { project: Project; onSaveProject: (project: Project) => void }) {
  const savedTitle = project.name;
  const savedTheme = project.gamePlan?.theme || "";
  const [title, setTitle] = useState(savedTitle);
  const [theme, setTheme] = useState(savedTheme);
  // The saved pair as last seen: when the saved values change
  // underneath the block (Jewel sets them in conversation, the
  // top-bar rename lands), a field the user is not editing follows
  // the saved value, while a field mid-edit keeps their text.
  const seen = useRef({ title: savedTitle, theme: savedTheme });
  useEffect(() => {
    const prev = seen.current;
    if (prev.title !== savedTitle) setTitle(current => (current === prev.title ? savedTitle : current));
    if (prev.theme !== savedTheme) setTheme(current => (current === prev.theme ? savedTheme : current));
    seen.current = { title: savedTitle, theme: savedTheme };
  }, [savedTitle, savedTheme]);

  function saveTitle() {
    if (!title.trim()) { setTitle(savedTitle); return; }
    if (title !== savedTitle) onSaveProject({ ...project, name: title, updatedAt: "just now" });
  }
  function saveTheme() {
    if (theme !== savedTheme) onSaveProject({ ...project, gamePlan: { ...(project.gamePlan || {}), theme }, updatedAt: "just now" });
  }
  function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") event.currentTarget.blur();
  }

  return (
    <div className="gsw-card gsw-show">
      <div className="gsw-display gsw-show-head">Your show</div>
      <div className="gsw-show-fields">
        <label className="gsw-show-field" htmlFor="gsw-show-title">
          <span>Title of your show</span>
          <input
            id="gsw-show-title"
            type="text"
            maxLength={100}
            value={title}
            onChange={event => setTitle(event.target.value)}
            onBlur={saveTitle}
            onKeyDown={blurOnEnter}
          />
        </label>
        <label className="gsw-show-field" htmlFor="gsw-show-theme">
          <span>Theme, vibe, or subject</span>
          <input
            id="gsw-show-theme"
            type="text"
            maxLength={200}
            value={theme}
            onChange={event => setTheme(event.target.value)}
            onBlur={saveTheme}
            onKeyDown={blurOnEnter}
          />
        </label>
      </div>
    </div>
  );
}
