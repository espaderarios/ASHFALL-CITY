import * as THREE from "three";

export type ProximityAssetRelease = () => void;
export type ProximityAssetLoadSettled = (release?: ProximityAssetRelease) => void;

export interface ProximityAssetRegistration {
  /** Stable identifier used to prevent duplicate registrations. */
  id: string;
  position: THREE.Vector3;
  loadDistance: number;
  unloadDistance: number;
  label: string;
  /** Called when the player enters loadDistance. Must settle exactly once. */
  load: (settled: ProximityAssetLoadSettled) => void;
  /** Return false to keep an asset loaded temporarily, e.g. while a dialogue is open. */
  canUnload?: () => boolean;
}

type AssetState = "idle" | "loading" | "loaded";

interface ProximityAssetTask extends ProximityAssetRegistration {
  state: AssetState;
  release?: ProximityAssetRelease;
  generation: number;
  retryBlockedUntilOutside: boolean;
}

/**
 * Loads independently packaged world assets as the player approaches and
 * releases their scene/physics resources after the player leaves a larger
 * hysteresis radius. The manager owns lifecycle callbacks, not GLTF resources.
 */
export class ProximityAssetStreamer {
  private readonly tasks = new Map<string, ProximityAssetTask>();
  private disposed = false;

  register(registration: ProximityAssetRegistration): void {
    if (this.disposed) throw new Error("Cannot register assets on a disposed streamer.");
    const id = registration.id.trim();
    if (!id) throw new Error("A proximity asset requires a stable id.");
    if (this.tasks.has(id)) {
      throw new Error(`Proximity asset "${id}" is already registered.`);
    }

    const loadDistance = Math.max(1, registration.loadDistance);
    const unloadDistance = Math.max(loadDistance + 1, registration.unloadDistance);
    this.tasks.set(id, {
      ...registration,
      id,
      position: registration.position.clone(),
      loadDistance,
      unloadDistance,
      state: "idle",
      generation: 0,
      retryBlockedUntilOutside: false,
    });
  }

  update(focus: THREE.Vector3): void {
    if (this.disposed) return;
    this.lastFocusX = focus.x;
    this.lastFocusZ = focus.z;

    for (const task of this.tasks.values()) {
      const distance = Math.hypot(
        focus.x - task.position.x,
        focus.z - task.position.z,
      );
      const insideLoadRadius = distance <= task.loadDistance;
      const outsideUnloadRadius = distance > task.unloadDistance;

      if (!insideLoadRadius) task.retryBlockedUntilOutside = false;

      if (task.state === "loaded") {
        if (outsideUnloadRadius && (task.canUnload?.() ?? true)) {
          this.releaseTask(task);
        }
        continue;
      }

      if (
        task.state === "idle" &&
        insideLoadRadius &&
        !task.retryBlockedUntilOutside
      ) {
        this.startLoad(task);
      }
    }
  }

  /** Releases one asset and removes its registration. */
  unregister(id: string): boolean {
    const task = this.tasks.get(id);
    if (!task) return false;
    task.generation += 1;
    if (task.state === "loaded") this.releaseTask(task);
    this.tasks.delete(id);
    return true;
  }

  get loadedCount(): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.state === "loaded") count += 1;
    }
    return count;
  }

  get loadingCount(): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.state === "loading") count += 1;
    }
    return count;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const task of this.tasks.values()) {
      task.generation += 1;
      if (task.state === "loaded") this.releaseTask(task);
    }
    this.tasks.clear();
  }

  private startLoad(task: ProximityAssetTask): void {
    const generation = ++task.generation;
    task.state = "loading";
    let settled = false;

    const settle: ProximityAssetLoadSettled = (release) => {
      if (settled) {
        // A faulty loader must not leak a second asset result.
        release?.();
        return;
      }
      settled = true;

      const stillRegistered = this.tasks.get(task.id) === task;
      if (this.disposed || !stillRegistered || task.generation !== generation) {
        release?.();
        return;
      }

      if (!release) {
        task.state = "idle";
        task.retryBlockedUntilOutside = true;
        console.warn(`[streaming] ${task.label} did not finish with a release handler; it will retry after the player leaves its load radius.`);
        return;
      }

      task.release = release;
      task.state = "loaded";

      const distance = Math.hypot(
        task.position.x - this.lastFocusX,
        task.position.z - this.lastFocusZ,
      );
      if (distance > task.unloadDistance && (task.canUnload?.() ?? true)) {
        this.releaseTask(task);
      }
    };

    try {
      task.load(settle);
    } catch (error) {
      if (!settled && task.generation === generation) {
        task.state = "idle";
        task.retryBlockedUntilOutside = true;
      }
      console.error(`[streaming] Could not load ${task.label}.`, error);
    }
  }

  private lastFocusX = 0;
  private lastFocusZ = 0;

  private releaseTask(task: ProximityAssetTask): void {
    const release = task.release;
    task.release = undefined;
    task.state = "idle";
    task.generation += 1;
    if (!release) return;
    try {
      release();
    } catch (error) {
      console.error(`[streaming] Could not release ${task.label}.`, error);
    }
  }
}
