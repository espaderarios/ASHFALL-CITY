import * as THREE from "three";
import type { PhysicsWorld } from "../physics/physicsWorld";
import { CollisionLayer } from "./collisionLayers";
import { getEnvironmentObjectRole } from "../world/environmentObjectRole";
import { debugLog } from "../core/debugLog";

// Ashfall ground is aligned to y = 0, so roads, sidewalks and curbs just above
// it need their own colliders.
export function registerRoadColliders(
  physics: PhysicsWorld,
  root: THREE.Object3D,
  groundMesh: THREE.Mesh,
  sectorId = "ashfall-city",
): number {
  let count = 0;
  const vertex = new THREE.Vector3();
  root.updateMatrixWorld(true);

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object === groundMesh) return;
    if (object.userData.isLiquid) return;
    if (getEnvironmentObjectRole(object) !== "solid") return; // your Solid_ meshes

    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    // flat surfaces, plus oversized meshes your size limit would skip
    if (size.y > 1 && size.x <= 100 && size.z <= 100) return;

    const position = object.geometry.getAttribute("position");
    if (!position || position.count < 3 || position.count > 120_000) return;
    const vertices = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      vertex.toArray(vertices, i * 3);
    }
    const index = object.geometry.index;
    const sourceIndexCount = index ? index.count : position.count;
    const triangleIndexCount = Math.floor(sourceIndexCount / 3) * 3;
    if (triangleIndexCount < 3) return;
    const indices = new Uint32Array(triangleIndexCount);
    for (let i = 0; i < indices.length; i++) {
      indices[i] = index ? index.getX(i) : i;
    }

    physics.addStaticTrimesh(
      sectorId,
      vertices,
      indices,
      CollisionLayer.WalkableSurface,
      { friction: 0, restitution: 0 },
    );
    debugLog("[road collider]", object.name, "top:", box.max.y.toFixed(3));
    count++;
  });

  debugLog(`[physics] Added ${count} road/sidewalk colliders.`);
  return count;
}