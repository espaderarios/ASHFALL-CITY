import { useEffect, useRef } from "react";
import { createGame } from "../createGame";
import type { GameCallbacks } from "../gameCallbacks";

export function AshfallScene(props: GameCallbacks) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const callbacksRef = useRef<GameCallbacks>(props);

  // The game is created once; keep it pointed at the latest handlers.
  useEffect(() => {
    callbacksRef.current = props;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return createGame(canvas, callbacksRef);
  }, []);

  return (
    <div className="scene-viewport">
      <canvas
        ref={canvasRef}
        className="scene-canvas"
        aria-label="Ashfall City game scene"
      />
      <div className="scene-vignette" aria-hidden="true" />
    </div>
  );
}
