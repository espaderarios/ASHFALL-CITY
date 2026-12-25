import type { WebGLRenderer } from "three";

const FRAME_SAMPLE_CAPACITY = 120;
const HITCH_SAMPLE_CAPACITY = 300;
const UI_REFRESH_SECONDS = 0.25;
const HITCH_THRESHOLD_MS = 33.3;

function percentile(values: number[], fraction: number) {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  const index = Math.min(
    values.length - 1,
    Math.max(0, Math.ceil(values.length * fraction) - 1),
  );
  return values[index];
}

/**
 * Lightweight development-only performance overlay.
 *
 * Main-thread work measures the time spent inside the game's animation
 * callback, including JavaScript updates and WebGL command submission. It is
 * not a direct measurement of GPU execution time.
 */
export class PerformanceMonitor {
  private readonly root: HTMLDivElement;
  private readonly output: HTMLPreElement;
  private readonly startedAt = performance.now();
  private sceneReadySeconds: number | null = null;
  private visible = false;
  private disposed = false;

  private readonly frameSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly workSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly physicsSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private sampleCursor = 0;
  private sampleCount = 0;

  private readonly hitchSamples = new Uint8Array(HITCH_SAMPLE_CAPACITY);
  private hitchCursor = 0;
  private hitchCount = 0;

  private fpsFrames = 0;
  private fpsElapsed = 0;
  private currentFps = 0;
  private refreshElapsed = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement("section");
    this.root.setAttribute("aria-label", "Ashfall City performance monitor");
    this.root.style.cssText = [
      "position:absolute",
      "top:12px",
      "left:12px",
      "z-index:30",
      "display:none",
      "width:min(360px,calc(100% - 24px))",
      "padding:10px 12px",
      "border:1px solid rgba(192,194,202,.24)",
      "border-radius:5px",
      "background:rgba(19,23,22,.92)",
      "color:#d8ddd9",
      "box-shadow:0 8px 24px rgba(0,0,0,.28)",
      "pointer-events:none",
      "backdrop-filter:blur(8px)",
    ].join(";");

    const heading = document.createElement("div");
    heading.textContent = "ASHFALL CITY  /  PERFORMANCE";
    heading.style.cssText = [
      "margin-bottom:7px",
      "color:#c4a477",
      "font:600 10px/1.4 Consolas,monospace",
      "letter-spacing:.12em",
    ].join(";");

    this.output = document.createElement("pre");
    this.output.style.cssText = [
      "margin:0",
      "white-space:pre-wrap",
      "font:11px/1.55 Consolas,'Courier New',monospace",
      "color:#d8ddd9",
    ].join(";");
    this.output.textContent = "Waiting for the first gameplay samples…";

    const footer = document.createElement("div");
    footer.textContent = "F3: hide monitor  |  Frame and resource metrics are estimates";
    footer.style.cssText = [
      "margin-top:7px",
      "color:#929b96",
      "font:9px/1.4 Consolas,monospace",
    ].join(";");

    this.root.append(heading, this.output, footer);
    host.appendChild(this.root);
    window.addEventListener("keydown", this.handleKeyDown);
  }

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (
      event.code !== "F3" ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }

    event.preventDefault();
    this.visible = !this.visible;
    this.root.style.display = this.visible ? "block" : "none";
  };

  markSceneReady() {
    if (this.sceneReadySeconds === null) {
      this.sceneReadySeconds = (performance.now() - this.startedAt) / 1000;
    }
  }

  record(
    frameSeconds: number,
    mainThreadWorkMs: number,
    physicsStepMs: number,
    renderer: WebGLRenderer,
  ) {
    if (this.disposed || !Number.isFinite(frameSeconds) || frameSeconds <= 0) return;
    // Ignore tab suspension or breakpoint pauses so they do not distort the
    // gameplay frame-time samples.
    if (frameSeconds > 0.5) return;

    const frameMs = frameSeconds * 1000;
    const sampleIndex = this.sampleCursor;
    this.frameSamples[sampleIndex] = frameMs;
    this.workSamples[sampleIndex] = Math.max(0, mainThreadWorkMs);
    this.physicsSamples[sampleIndex] = Math.max(0, physicsStepMs);
    this.sampleCursor = (sampleIndex + 1) % FRAME_SAMPLE_CAPACITY;
    this.sampleCount = Math.min(FRAME_SAMPLE_CAPACITY, this.sampleCount + 1);

    const isHitch = frameMs > HITCH_THRESHOLD_MS ? 1 : 0;
    this.hitchCount -= this.hitchSamples[this.hitchCursor];
    this.hitchSamples[this.hitchCursor] = isHitch;
    this.hitchCount += isHitch;
    this.hitchCursor = (this.hitchCursor + 1) % HITCH_SAMPLE_CAPACITY;

    this.fpsFrames += 1;
    this.fpsElapsed += frameSeconds;
    if (this.fpsElapsed >= 1) {
      this.currentFps = this.fpsFrames / this.fpsElapsed;
      this.fpsFrames = 0;
      this.fpsElapsed = 0;
    }

    this.refreshElapsed += frameSeconds;
    if (this.refreshElapsed < UI_REFRESH_SECONDS) return;
    this.refreshElapsed %= UI_REFRESH_SECONDS;
    this.refresh(renderer);
  }

  private recentValues(samples: Float32Array) {
    const values: number[] = [];
    for (let index = 0; index < this.sampleCount; index += 1) {
      values.push(samples[index]);
    }
    return values;
  }

  private refresh(renderer: WebGLRenderer) {
    const frameValues = this.recentValues(this.frameSamples);
    const workValues = this.recentValues(this.workSamples);
    const physicsValues = this.recentValues(this.physicsSamples);

    const average = (values: number[]) =>
      values.length === 0
        ? 0
        : values.reduce((sum, value) => sum + value, 0) / values.length;

    const frameAverage = average(frameValues);
    const frameP95 = percentile(frameValues, 0.95);
    const workP95 = percentile(workValues, 0.95);
    const physicsP95 = percentile(physicsValues, 0.95);
    const frameMaximum = frameValues.length > 0 ? Math.max(...frameValues) : 0;
    const { calls, triangles } = renderer.info.render;
    const { geometries, textures } = renderer.info.memory;
    const sceneLoad = this.sceneReadySeconds === null
      ? "still loading"
      : `${this.sceneReadySeconds.toFixed(1)} s to ready`;

    this.output.textContent = [
      `FPS             ${this.currentFps.toFixed(0)}  (60 target / 30 fallback)`,
      `Frame avg / p95 ${frameAverage.toFixed(1)} / ${frameP95.toFixed(1)} ms`,
      `Frame max       ${frameMaximum.toFixed(1)} ms`,
      `Main-thread p95 ${workP95.toFixed(1)} ms`,
      `Physics p95     ${physicsP95.toFixed(2)} ms`,
      `Hitches >33 ms  ${this.hitchCount} in last ${HITCH_SAMPLE_CAPACITY} frames`,
      `Draw calls      ${calls.toLocaleString()}`,
      `Triangles       ${triangles.toLocaleString()}`,
      `Geometries      ${geometries.toLocaleString()}`,
      `Textures        ${textures.toLocaleString()}`,
      `Pixel ratio     ${renderer.getPixelRatio().toFixed(2)}`,
      `Startup         ${sceneLoad}`,
      "GPU execution time is not measured by this overlay.",
    ].join("\n");
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("keydown", this.handleKeyDown);
    this.root.remove();
  }
}
