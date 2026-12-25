import * as THREE from "three";
import { shouldCastEnvironmentShadow, shouldReceiveEnvironmentShadow } from "../../config";
import { getEnvironmentObjectRole } from "../environmentObjectRole";
import { isColliderSized, toBuildingBounds } from "../meshUtils";
import type { WorldState } from "./loadContext";

/**
 * Shadow flags, walkable surfaces and camera blockers for one environment mesh.
 * Only building-sized geometry casts shadows; ground receives without casting.
 */
export function prepareEnvironmentMesh(
  mesh: THREE.Mesh,
  isGroundOrWalkable: boolean,
  world: WorldState,
) {
  const role = getEnvironmentObjectRole(mesh);
  const bounds = new THREE.Box3().setFromObject(mesh);
  const size = bounds.getSize(new THREE.Vector3());

  mesh.castShadow = !isGroundOrWalkable && shouldCastEnvironmentShadow(size);
  mesh.receiveShadow = shouldReceiveEnvironmentShadow(size, isGroundOrWalkable);

  if (isGroundOrWalkable) {
    world.walkableSurfaces.push({ mesh, bounds: toBuildingBounds(bounds) });
  }
  if ((role === "solid" || role === "collision") && isColliderSized(size)) {
    world.cameraCollisionMeshes.push(mesh);
  }
}
