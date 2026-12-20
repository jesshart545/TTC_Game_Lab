"use client";
import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import { normalizePlacement, movePlacement, resizePlacementFromHandle, type ResizeHandle } from '../lib/overlay-placement';
import { safeYoutubePlacement, type YouTubePlacement } from "../lib/youtube";

/** Perimeter-handle sizing, exactly like Jessica's demo video (2026-12-19).
 *
 *  Click the item to select it: eight small circular handles appear
 *  around its outer perimeter — the four corners and the four edge
 *  midpoints. Drag a handle to resize the item from that side; drag
 *  the item itself to move it. Click anywhere else to deselect it and
 *  the handles hide. There are no separate sizing controls — no size
 *  presets, no width/height number fields. Sizing is only the
 *  perimeter handles; positioning is only drag and drop. */
const HANDLES: { id: ResizeHandle; label: string; x: string; y: string; cursor: string }[] = [
  { id: "nw", label: "top-left", x: "0%", y: "0%", cursor: "nwse-resize" },
  { id: "n", label: "top", x: "50%", y: "0%", cursor: "ns-resize" },
  { id: "ne", label: "top-right", x: "100%", y: "0%", cursor: "nesw-resize" },
  { id: "e", label: "right", x: "100%", y: "50%", cursor: "ew-resize" },
  { id: "se", label: "bottom-right", x: "100%", y: "100%", cursor: "nwse-resize" },
  { id: "s", label: "bottom", x: "50%", y: "100%", cursor: "ns-resize" },
  { id: "sw", label: "bottom-left", x: "0%", y: "100%", cursor: "nesw-resize" },
  { id: "w", label: "left", x: "0%", y: "50%", cursor: "ew-resize" },
];

export default function YouTubePlacementEditor({ placement, onChange, onPreviewChange, label = "YouTube", normalize: normalizeProp, defaultSelected = true }: {
  placement: YouTubePlacement;
  onChange: (value: YouTubePlacement) => void;
  onPreviewChange?: (value: YouTubePlacement | null) => void;
  label?: string;
  normalize?: (value: YouTubePlacement) => YouTubePlacement;
  defaultSelected?: boolean;
}) {
  const [selected, setSelected] = useState(defaultSelected);
  const [draft, setDraft] = useState<YouTubePlacement | null>(null);
  const drag = useRef<{ x: number; y: number; width: number; height: number; placement: YouTubePlacement; handle: ResizeHandle | null } | null>(null);
  const pending = useRef<YouTubePlacement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const value = draft || placement;
  const normalize = (next: YouTubePlacement) => normalizeProp ? normalizeProp(next) : label === "YouTube" ? safeYoutubePlacement(next) : normalizePlacement(next);

  // Clicking anywhere outside this editor deselects it, so its
  // perimeter handles hide — exactly like the demo video. A click on
  // another editor's box deselects this one and selects that one.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setSelected(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  function start(event: PointerEvent<HTMLButtonElement>, handle: ResizeHandle | null) {
    const canvas = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
    if (!canvas) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelected(true);
    pending.current = null;
    drag.current = { x: event.clientX, y: event.clientY, width: canvas.width, height: canvas.height, placement: normalize(value), handle };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current; if (!current) return;
    const dx = (event.clientX - current.x) / current.width * 100, dy = (event.clientY - current.y) / current.height * 100;
    const next = normalize(current.handle ? resizePlacementFromHandle(current.placement, current.handle, dx, dy) : movePlacement(current.placement, dx, dy));
    pending.current = next; setDraft(next); onPreviewChange?.(next);
  }
  function finish() { if (drag.current) { drag.current = null; const next = pending.current; pending.current = null; if (next) onChange(next); setDraft(null); onPreviewChange?.(null); } }
  function cancel() { drag.current = null; pending.current = null; setDraft(null); onPreviewChange?.(null); }

  function keyMove(event: KeyboardEvent<HTMLButtonElement>) {
    const delta = event.shiftKey ? 5 : 1;
    const changes: Record<string, YouTubePlacement> = {
      ArrowLeft: { ...value, x: value.x - delta },
      ArrowRight: { ...value, x: value.x + delta },
      ArrowUp: { ...value, y: value.y - delta },
      ArrowDown: { ...value, y: value.y + delta },
    };
    if (changes[event.key]) { event.preventDefault(); onChange(normalize(changes[event.key])); }
  }
  function keyResize(handle: ResizeHandle) {
    return (event: KeyboardEvent<HTMLButtonElement>) => {
      const d = event.shiftKey ? 5 : 1;
      const deltas: Record<string, [number, number]> = {
        ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d],
      };
      const delta = deltas[event.key];
      if (!delta) return;
      // Only the axes this handle moves: a top/bottom handle ignores
      // horizontal arrows, a left/right handle ignores vertical ones.
      const dx = handle.includes("e") || handle.includes("w") ? delta[0] : 0;
      const dy = handle.includes("n") || handle.includes("s") ? delta[1] : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      onChange(normalize(resizePlacementFromHandle(value, handle, dx, dy)));
    };
  }

  return <div ref={root} style={{ position: "absolute", left: value.x + "%", top: value.y + "%", width: value.width + "%", height: value.height + "%", border: selected ? "2px solid #20e8ff" : "2px solid transparent", zIndex: 99, pointerEvents: "none", boxSizing: "border-box" }}>
    <button type="button" aria-label={`Move ${label}`} onPointerDown={e => start(e, null)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onKeyDown={keyMove} style={{ position: "absolute", inset: 0, pointerEvents: "auto", touchAction: "none", cursor: "move", background: selected ? "#20e8ff11" : "transparent", color: "white", border: 0, opacity: selected ? 1 : 0 }}>{label} · drag to move</button>
    {selected && HANDLES.map(h => (
      <button key={h.id} type="button" aria-label={`Resize ${label} (${h.label})`} onPointerDown={e => start(e, h.id)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onKeyDown={keyResize(h.id)} style={{ position: "absolute", left: h.x, top: h.y, width: 18, height: 18, transform: "translate(-50%,-50%)", borderRadius: "50%", background: "#fff", border: "2px solid #0d2730", boxShadow: "0 1px 4px rgba(0,0,0,.5)", pointerEvents: "auto", touchAction: "none", cursor: h.cursor, padding: 0, zIndex: 100 }} />
    ))}
  </div>;
}
