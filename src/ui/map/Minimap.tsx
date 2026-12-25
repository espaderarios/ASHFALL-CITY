import { useEffect, useRef, useState } from "react";
import { mapState } from "./mapState";
import "./Minimap.css";

const PIXELS = 640;
const LOCAL_SPAN = 90; // world units visible while collapsed

export function Minimap() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === "m") setExpanded((open) => !open);
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    let frame = 0;
    let drawnAt = -Infinity;
    let drawnState = "";
    const draw = (now = performance.now()) => {
      frame = requestAnimationFrame(draw);
      if (now - drawnAt < 50) return; // 20 updates a second is plenty for a map
      const { image, minX, minZ, size, x, z, heading } = mapState;
      // Skip the redraw while nothing on the map has changed.
      const next = `${image?.complete}|${x.toFixed(1)}|${z.toFixed(1)}|${heading.toFixed(2)}`;
      if (next === drawnState) return;
      drawnState = next;
      drawnAt = now;
      context.fillStyle = "#202523";
      context.fillRect(0, 0, PIXELS, PIXELS);
      if (!image?.complete) return;

      // Collapsed: follow the player. Expanded: show the whole world.
      const span = expanded ? size : Math.min(LOCAL_SPAN, size);
      const left = expanded ? minX : x - span / 2;
      const top = expanded ? minZ : z - span / 2;
      const scale = PIXELS / span;
      context.drawImage(image, (minX - left) * scale, (minZ - top) * scale,
        size * scale, size * scale);

      context.save();
      context.translate((x - left) * scale, (z - top) * scale);
      context.rotate(-heading);
      const arrow = expanded ? 14 : 24;
      context.beginPath();
      context.moveTo(0, -arrow);
      context.lineTo(arrow * 0.7, arrow * 0.8);
      context.lineTo(0, arrow * 0.4);
      context.lineTo(-arrow * 0.7, arrow * 0.8);
      context.closePath();
      context.fillStyle = "#e8b04a";
      context.strokeStyle = "#111";
      context.lineWidth = 3;
      context.stroke();
      context.fill();
      context.restore();
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [expanded]);

  return (
    <button
      type="button"
      className={`minimap${expanded ? " minimap--expanded" : ""}`}
      aria-expanded={expanded}
      aria-label={expanded ? "Shrink map" : "Expand map"}
      onClick={(event) => {
        setExpanded((open) => !open);
        if (event.detail > 0) event.currentTarget.blur(); // keep game keys free
      }}
    >
      <canvas ref={canvasRef} width={PIXELS} height={PIXELS} />
      <span className="minimap-caption">
        <span>N ↑</span>
        <span><kbd>M</kbd> {expanded ? "CLOSE MAP" : "EXPAND"}</span>
      </span>
    </button>
  );
}
