import * as THREE from "three";
import { getNameTokens } from "../environmentObjectRole";
import { debugLog } from "../../core/debugLog";

const GROUND_TOKENS = ["ground", "walkable", "terrain", "floor"];

function hasGroundName(object: THREE.Object3D) {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (getNameTokens(current.name).some((token) => GROUND_TOKENS.includes(token))) {
      return true;
    }
  }
  return false;
}

/**
 * Picks the town's ground mesh. A mesh named Ground/Walkable wins over the
 * largest flat mesh. Searches the whole GLB, because a named ground can be a
 * sibling of Sketchfab_model. Logs a mesh report and returns null on failure.
 */
export function findRuinedCityGround(city: THREE.Object3D): THREE.Mesh | null {
  const candidates: {
    mesh: THREE.Mesh;
    size: THREE.Vector3;
    named: boolean;
  }[] = [];

  city.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.userData.isLiquid) return;
    object.updateWorldMatrix(true, false);
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    if (
      !Number.isFinite(size.x) ||
      !Number.isFinite(size.y) ||
      !Number.isFinite(size.z) ||
      size.x <= 1 ||
      size.z <= 1
    ) return;

    const named = hasGroundName(object);
    const isLargeFlat = size.x >= 100 && size.z >= 100 && size.y < 20;
    if (named || isLargeFlat) candidates.push({ mesh: object, size, named });
  });

  candidates.sort(
    (a, b) =>
      Number(b.named) - Number(a.named) ||
      b.size.x * b.size.z - a.size.x * a.size.z,
  );
  const selected = candidates[0];

  if (!selected) {
    console.error(
      "[world] RuinedCity ground selection failed. No mesh named Ground/Walkable was found and no large flat fallback mesh met the size test.",
    );
    city.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
      debugLog("[world] RuinedCity mesh bounds:", object.name, {
        x: Number(size.x.toFixed(2)),
        y: Number(size.y.toFixed(2)),
        z: Number(size.z.toFixed(2)),
        namedGround: hasGroundName(object),
      });
    });
    return null;
  }

  debugLog("[world] Selected Ruined City ground mesh:", selected.mesh.name, {
    selection: selected.named ? "explicit Ground/Walkable name" : "large-flat-mesh fallback",
    dimensions: {
      x: Number(selected.size.x.toFixed(2)),
      y: Number(selected.size.y.toFixed(2)),
      z: Number(selected.size.z.toFixed(2)),
    },
  });
  return selected.mesh;
}

/** Ground height lookup over the town; `fallbackY` covers holes in the mesh. */
export function createGroundSampler(ground: THREE.Mesh, fallbackY: number) {
  ground.updateWorldMatrix(true, false);
  const bounds = new THREE.Box3().setFromObject(ground);
  const rayOriginY = bounds.max.y + 150;
  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);

  return (x: number, z: number): number | null => {
    origin.set(x, rayOriginY, z);
    raycaster.near = 0;
    raycaster.far = Infinity;
    raycaster.set(origin, down);
    const hit = raycaster.intersectObject(ground, false)[0];
    if (hit && Number.isFinite(hit.point.y)) return hit.point.y;

    const insideFootprint =
      x >= bounds.min.x - 1 &&
      x <= bounds.max.x + 1 &&
      z >= bounds.min.z - 1 &&
      z <= bounds.max.z + 1;
    return insideFootprint ? fallbackY : null;
  };
}
