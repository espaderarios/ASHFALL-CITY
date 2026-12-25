import * as THREE from "three";

export interface BuildingBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface WalkableSurface {
  mesh: THREE.Mesh;
  bounds: BuildingBounds;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const PLAYER_STEP_HEIGHT = 0.3;
export const VEHICLE_HALF_LENGTH = 2.28;
export const VEHICLE_HALF_WIDTH = 1.1;
export const VEHICLE_HEIGHT = 1.6;

const surfaceRaycaster = new THREE.Raycaster();
const surfaceRayOrigin = new THREE.Vector3();
const surfaceRayDirection = new THREE.Vector3(0, -1, 0);
const surfaceNormalMatrix = new THREE.Matrix3();
const surfaceNormal = new THREE.Vector3();

export function getWalkableSurfaceHeight(
  x: number,
  z: number,
  currentY: number,
  surfaces: WalkableSurface[],
  maxStepUp = PLAYER_STEP_HEIGHT,
  maxStepDown = PLAYER_STEP_HEIGHT,
): number | undefined {
  if (surfaces.length === 0) return undefined;

  const minY = currentY - maxStepDown;
  const maxY = currentY + maxStepUp;
  const candidateMeshes = surfaces
    .filter(
      ({ bounds }) =>
        bounds.minX <= x &&
        bounds.maxX >= x &&
        bounds.minZ <= z &&
        bounds.maxZ >= z &&
        bounds.minY <= maxY &&
        bounds.maxY >= minY,
    )
    .map(({ mesh }) => mesh);
  if (candidateMeshes.length === 0) return undefined;

  surfaceRayOrigin.set(x, currentY + maxStepUp + 0.01, z);
  surfaceRaycaster.set(surfaceRayOrigin, surfaceRayDirection);
  surfaceRaycaster.far = maxStepUp + maxStepDown + 0.02;
  const intersections = surfaceRaycaster.intersectObjects(
    candidateMeshes,
    false,
  );

  for (const intersection of intersections) {
    if (!intersection.face) continue;
    surfaceNormal
      .copy(intersection.face.normal)
      .applyMatrix3(
        surfaceNormalMatrix.getNormalMatrix(intersection.object.matrixWorld),
      )
      .normalize();
    if (
      surfaceNormal.y < 0.7 ||
      intersection.point.y > currentY + maxStepUp ||
      intersection.point.y < currentY - maxStepDown
    ) {
      continue;
    }
    return intersection.point.y;
  }

  return undefined;
}

export function getVehicleBounds(
  position: THREE.Vector3,
  rotationY: number,
): BuildingBounds {
  const halfX =
    Math.abs(Math.cos(rotationY)) * VEHICLE_HALF_LENGTH +
    Math.abs(Math.sin(rotationY)) * VEHICLE_HALF_WIDTH;
  const halfZ =
    Math.abs(Math.sin(rotationY)) * VEHICLE_HALF_LENGTH +
    Math.abs(Math.cos(rotationY)) * VEHICLE_HALF_WIDTH;

  return {
    minX: position.x - halfX,
    maxX: position.x + halfX,
    minY: position.y,
    maxY: position.y + VEHICLE_HEIGHT,
    minZ: position.z - halfZ,
    maxZ: position.z + halfZ,
  };
}

export function isVehicleWithinWorldBounds(
  position: THREE.Vector3,
  rotationY: number,
  worldBounds: WorldBounds,
) {
  const bounds = getVehicleBounds(position, rotationY);
  if (
    bounds.minX < worldBounds.minX ||
    bounds.maxX > worldBounds.maxX ||
    bounds.minZ < worldBounds.minZ ||
    bounds.maxZ > worldBounds.maxZ
  ) {
    return false;
  }
  return true;
}
