export function CameraHint() {
  return (
    <div
      className="camera-control-hint"
      aria-label="Camera controls: C changes view, drag to orbit, wheel to zoom, brackets adjust sensitivity"
    >
      <span><kbd>C</kbd> POV</span>
      <span>DRAG ORBIT</span>
      <span>WHEEL ZOOM</span>
      <span><kbd>[ ]</kbd> SENSITIVITY</span>
    </div>
  );
}
