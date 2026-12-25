import * as THREE from "three";
import { BUS_STOP_PLATFORM_CLEARANCE, PLAYER_SPAWN_CLEARANCE } from "../../config";
import { debugLog } from "../../core/debugLog";

interface SpawnSearch {
  model: THREE.Object3D;
  station: THREE.Object3D;
  platform: THREE.Mesh | null;
  groundY: number;
  groundHeightAt: (x: number, z: number) => number | null;
}

/**
 * Chooses where the player appears. The centre of the platform can be inside
 * the shelter's own solid meshes (which looks like an invisible wall), so use
 * an exterior spawn marker, or step out beyond the front of the whole station.
 */
export function chooseBusStopSpawn({
  model,
  station,
  platform,
  groundY,
  groundHeightAt,
}: SpawnSearch) {
  const bounds = new THREE.Box3().setFromObject(station);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());

  const marker =
    model.getObjectByName("Player_Spawn") ??
    model.getObjectByName("Bus_Stop_Spawn") ??
    model.getObjectByName("Spawn_Player") ??
    model.getObjectByName("BusStopSpawn");
  const markerPosition = marker?.getWorldPosition(new THREE.Vector3());
  const markerInside =
    markerPosition !== undefined &&
    markerPosition.x >= bounds.min.x - 0.25 &&
    markerPosition.x <= bounds.max.x + 0.25 &&
    markerPosition.z >= bounds.min.z - 0.25 &&
    markerPosition.z <= bounds.max.z + 0.25;
  const useMarker = markerPosition !== undefined && !markerInside;

  const position = new THREE.Vector3();
  if (useMarker) {
    const supportY = platform
      ? new THREE.Box3().setFromObject(platform).max.y
      : groundY + BUS_STOP_PLATFORM_CLEARANCE;
    position.copy(markerPosition);
    position.y =
      Math.max(
        position.y,
        groundHeightAt(position.x, position.z) ?? supportY,
        supportY,
      ) + PLAYER_SPAWN_CLEARANCE;
  } else {
    const forward = flatForward(model);
    const halfDepth =
      Math.abs(forward.x) * size.x * 0.5 + Math.abs(forward.z) * size.z * 0.5;
    position.copy(center).addScaledVector(forward, halfDepth + 1.5);
    // Stand on the city ground, not at the higher platform elevation.
    position.y =
      (groundHeightAt(position.x, position.z) ?? groundY) + PLAYER_SPAWN_CLEARANCE;
    if (markerInside) {
      console.warn(
        "[world] Player_Spawn is inside the bus-stop model bounds; moving spawn outside the shelter footprint.",
      );
    }
  }
  debugLog(
    `[world] Player spawn selected (${useMarker ? "named-marker" : "exterior-fallback"}): (${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}).`,
  );

  const facing = flatForward(useMarker ? marker! : model);
  const rotation = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    Math.atan2(-facing.x, -facing.z),
  );
  return { position, rotation };
}

/** The object's -Z direction flattened onto the ground plane. */
function flatForward(object: THREE.Object3D) {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(
    object.getWorldQuaternion(new THREE.Quaternion()),
  );
  forward.y = 0;
  if (forward.lengthSq() > 1e-6) return forward.normalize();
  return forward.set(0, 0, -1);
}
