import * as THREE from "three";
import { debugLog } from "../core/debugLog";

const ray = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3();
const rayDown = new THREE.Vector3(0, -1, 0);

/**
 * Height of the ground at world (x, z), found by shooting a ray straight down
 * onto the given ground mesh(es). Returns null if nothing is below that point.
 * `startY` must be above the tallest ground point (the scenes use max.y + 150).
 */
export function sampleGroundY(
  grounds: THREE.Object3D | THREE.Object3D[],
  x: number,
  z: number,
  startY = 500,
): number | null {
  rayOrigin.set(x, startY, z);
  ray.near = 0;
  ray.far = Infinity;
  ray.set(rayOrigin, rayDown);
  const targets = Array.isArray(grounds) ? grounds : [grounds];
  const hit = ray.intersectObjects(targets, true)[0];
  return hit && Number.isFinite(hit.point.y) ? hit.point.y : null;
}

export interface PlaceOptions {
  /** Small lift so the base never z-fights with the ground. */
  clearance?: number;
  /** Yaw in degrees, applied before measuring the footprint. */
  yawDeg?: number;
  /**
   * How to pick one height from the footprint samples.
   * "lowest": base sits on the lowest point, higher ground pokes into it (no floating gap).
   * "highest": base sits on the highest point (low side floats).
   * "average": in between.
   */
  mode?: "lowest" | "highest" | "average";
  /** Custom height lookup, e.g. s.ruinedCityGroundHeightAt. Overrides the raycast. */
  heightAt?: (x: number, z: number) => number | null;
}

/**
 * Put `building` at world (x, z) with its base resting on the ground there.
 * Works for any pivot: it measures the model's real bounding box.
 * Returns the world Y of the ground used, or null if no ground was found.
 */
export function placeOnGround(
  building: THREE.Object3D,
  grounds: THREE.Object3D | THREE.Object3D[],
  x: number,
  z: number,
  options: PlaceOptions = {},
): number | null {
  const { clearance = 0.02, yawDeg = 0, mode = "lowest", heightAt } = options;

  // Reset position, apply rotation, then measure the footprint at the origin.
  building.position.set(0, 0, 0);
  building.rotation.y = THREE.MathUtils.degToRad(yawDeg);
  building.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(building);
  if (box.isEmpty()) return null;

  // Sample the ground under the footprint corners and centre.
  const samples: Array<[number, number]> = [
    [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2],
    [box.min.x, box.min.z],
    [box.max.x, box.min.z],
    [box.min.x, box.max.z],
    [box.max.x, box.max.z],
  ];
  const heights: number[] = [];
  for (const [ox, oz] of samples) {
    const wx = x + ox;
    const wz = z + oz;
    const h = heightAt ? heightAt(wx, wz) : sampleGroundY(grounds, wx, wz);
    if (h !== null && Number.isFinite(h)) heights.push(h);
  }
  if (heights.length === 0) return null;

  const groundY =
    mode === "highest"
      ? Math.max(...heights)
      : mode === "average"
        ? heights.reduce((a, b) => a + b, 0) / heights.length
        : Math.min(...heights);

  // Move so the box centre is at (x, z) and its bottom touches groundY.
  const centreX = (box.min.x + box.max.x) / 2;
  const centreZ = (box.min.z + box.max.z) / 2;
  building.position.set(
    x - centreX,
    groundY + clearance - box.min.y,
    z - centreZ,
  );
  building.updateMatrixWorld(true);
  return groundY;
}

/** Console report: world-space bounds of a loaded environment (call after it is in the scene). */
export function logWorldBounds(label: string, root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(root);
  const c = b.getCenter(new THREE.Vector3());
  const s = b.getSize(new THREE.Vector3());
  const f = (n: number) => Number(n.toFixed(2));
  debugLog(`[coords] ${label}`, {
    min: { x: f(b.min.x), y: f(b.min.y), z: f(b.min.z) },
    max: { x: f(b.max.x), y: f(b.max.y), z: f(b.max.z) },
    center: { x: f(c.x), y: f(c.y), z: f(c.z) },
    size: { x: f(s.x), y: f(s.y), z: f(s.z) },
  });
}