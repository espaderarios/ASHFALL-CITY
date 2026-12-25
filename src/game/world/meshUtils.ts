import * as THREE from "three";
import type { BuildingBounds, WorldBounds } from "../physics/collision";
import { MAX_SOLID_COLLIDER_SIZE } from "../config";

export function getMeshMaterials(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

export function makeDoubleSided(mesh: THREE.Mesh) {
  for (const material of getMeshMaterials(mesh)) {
    material.side = THREE.DoubleSide;
    material.needsUpdate = true;
  }
}

export function toBuildingBounds(box: THREE.Box3): BuildingBounds {
  return {
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z,
  };
}

export function toWorldBounds(box: THREE.Box3): WorldBounds {
  return {
    minX: box.min.x,
    maxX: box.max.x,
    minZ: box.min.z,
    maxZ: box.max.z,
  };
}

export function unionWorldBounds(
  current: WorldBounds | null,
  incoming: WorldBounds,
): WorldBounds {
  if (!current) return incoming;
  return {
    minX: Math.min(current.minX, incoming.minX),
    maxX: Math.max(current.maxX, incoming.maxX),
    minZ: Math.min(current.minZ, incoming.minZ),
    maxZ: Math.max(current.maxZ, incoming.maxZ),
  };
}

/** True when a mesh has real 3D bounds that are small enough to act as a solid. */
export function isColliderSized(size: THREE.Vector3) {
  return (
    size.x > 0 &&
    size.y >= 0.1 &&
    size.z > 0 &&
    size.x <= MAX_SOLID_COLLIDER_SIZE &&
    size.z <= MAX_SOLID_COLLIDER_SIZE
  );
}
