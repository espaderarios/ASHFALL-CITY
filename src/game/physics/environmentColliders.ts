import * as THREE from "three";
import { CollisionLayer } from "./collisionLayers";
import { PhysicsWorld } from "./physicsWorld";
import {
  getEnvironmentObjectRole,
  isEnvironmentWalkableSurface,
} from "../world/environmentObjectRole";
import { debugLog } from "../core/debugLog";

const MAX_COLLIDER_SIZE = 100;
const MAX_TRIMESH_VERTICES = 120_000;
const FLAT_WALKABLE_THICKNESS = 0.16;
const MAX_FLAT_WALKABLE_DEPTH = 0.35;

function getPhysicsMaterial(object: THREE.Object3D, walkable: boolean) {
  const rawFriction = object.userData.physicsFriction;
  const rawRestitution = object.userData.physicsRestitution;
  return {
    friction: typeof rawFriction === "number" && Number.isFinite(rawFriction)
      ? THREE.MathUtils.clamp(rawFriction, 0, 1)
      : walkable ? 0.95 : 0.72,
    restitution: typeof rawRestitution === "number" && Number.isFinite(rawRestitution)
      ? THREE.MathUtils.clamp(rawRestitution, 0, 1)
      : 0,
  };
}

export interface EnvironmentColliderResult {
  triangleMeshes: number;
  boxColliders: number;
  skippedMeshes: number;
}

export function registerEnvironmentColliders(
  physics: PhysicsWorld,
  root: THREE.Object3D,
  groundMesh: THREE.Mesh | null,
  hasAuthoredColliders: boolean,
  sectorId = "ashfall-city",
) {
  const result: EnvironmentColliderResult = {
    triangleMeshes: 0,
    boxColliders: 0,
    skippedMeshes: 0,
  };
  root.updateMatrixWorld(true);

  if (groundMesh) {
    const groundBounds = new THREE.Box3().setFromObject(groundMesh);
    const groundSize = groundBounds.getSize(new THREE.Vector3());
    const slabThickness = Math.max(groundSize.y, 0.1);
    const groundTop = groundBounds.max.y;
    physics.addStaticBox(
      sectorId,
      new THREE.Vector3(
        (groundBounds.min.x + groundBounds.max.x) / 2,
        groundTop - slabThickness / 2,
        (groundBounds.min.z + groundBounds.max.z) / 2,
      ),
      new THREE.Vector3(
        groundSize.x / 2,
        slabThickness / 2,
        groundSize.z / 2,
      ),
      CollisionLayer.WalkableSurface,
      { friction: 0.95, restitution: 0 },
    );
    result.boxColliders += 1;
  }

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object === groundMesh) return;

    // Showroom vehicles register one dedicated solid bounds collider when
    // their GLB finishes loading. Skip their render meshes here to avoid
    // accidentally creating a separate collider for every body part.
    if (object.userData.isShowroomDisplayVehicle) return;

    // Liquids are volumes to wade and swim through, never walls or floors.
    if (object.userData.isLiquid) {
      result.skippedMeshes += 1;
      return;
    }

    const role = getEnvironmentObjectRole(object);
    const walkable = isEnvironmentWalkableSurface(object);
    const material = getPhysicsMaterial(object, walkable);
    const isAuthored = role === "solid" || role === "collision";
    if (role === "trigger") {
      const bounds = new THREE.Box3().setFromObject(object);
      if (bounds.isEmpty()) return;
      const size = bounds.getSize(new THREE.Vector3());
      if (
        size.x <= 0 ||
        size.y <= 0 ||
        size.z <= 0 ||
        size.x > MAX_COLLIDER_SIZE ||
        size.y > MAX_COLLIDER_SIZE ||
        size.z > MAX_COLLIDER_SIZE
      ) {
        result.skippedMeshes += 1;
        return;
      }

      physics.addSectorTriggerBox(
        sectorId,
        bounds.getCenter(new THREE.Vector3()),
        size.multiplyScalar(0.5),
        `environment-trigger-${object.uuid}`,
        {
          onEnter: () => debugLog(`[trigger] Entered "${object.name}".`),
          onExit: () => debugLog(`[trigger] Exited "${object.name}".`),
        },
      );
      return;
    }

    if (role === "visual" && !walkable) return;

    // A box around a building mesh would fill its rooms and doorways, so
    // buildings collide with their real triangles.
    if (role === "automatic" && !walkable && isBuildingMesh(object)) {
      if (addMeshTriangles(physics, object, CollisionLayer.StaticEnvironment, material, sectorId)) {
        result.triangleMeshes += 1;
      } else {
        result.skippedMeshes += 1;
        console.warn(`[physics] No collider for building mesh "${object.name}" (no usable triangles, or too many).`);
      }
      return;
    }
    if (role === "automatic" && !walkable && hasAuthoredColliders) return;

    const bounds = new THREE.Box3().setFromObject(object);
    const size = bounds.getSize(new THREE.Vector3());
    if (bounds.isEmpty()) return;

    // Flat walkable meshes are cheaper and more robust as thin box colliders
    // than as zero-thickness triangle surfaces. Keep sloped terrain on the
    // triangle-mesh path below so its actual shape is preserved.
    if (walkable && size.y <= MAX_FLAT_WALKABLE_DEPTH) {
      const thickness = Math.max(size.y, FLAT_WALKABLE_THICKNESS);
      const center = new THREE.Vector3(
        (bounds.min.x + bounds.max.x) * 0.5,
        bounds.max.y - thickness * 0.5,
        (bounds.min.z + bounds.max.z) * 0.5,
      );
      const halfExtents = new THREE.Vector3(
        size.x * 0.5,
        thickness * 0.5,
        size.z * 0.5,
      );
      physics.addStaticBox(
        sectorId,
        center,
        halfExtents,
        CollisionLayer.WalkableSurface,
        material,
      );
      result.boxColliders += 1;
      debugLog(
        `[physics] Registered flat walkable surface "${object.name}" as a ground box collider.`,
        {
          size: {
            x: Number(size.x.toFixed(2)),
            y: Number(size.y.toFixed(3)),
            z: Number(size.z.toFixed(2)),
          },
          topY: Number(bounds.max.y.toFixed(3)),
          vertices: (object.geometry.getAttribute("position")?.count ?? 0),
        },
      );
      return;
    }

    // Large walkable meshes use triangle colliders, so they bypass the box-size cap.
    const hasValidBounds =
      size.x > 0 &&
      size.y >= 0 &&
      size.z > 0 &&
      size.y <= MAX_COLLIDER_SIZE &&
      (walkable ||
        (size.x <= MAX_COLLIDER_SIZE && size.z <= MAX_COLLIDER_SIZE));
    if (!hasValidBounds) {
      if (isAuthored || walkable) result.skippedMeshes += 1;
      return;
    }

    if (isAuthored || walkable) {
      const layer = walkable
        ? CollisionLayer.WalkableSurface
        : CollisionLayer.StaticEnvironment;
      if (addMeshTriangles(physics, object, layer, material, sectorId)) {
        result.triangleMeshes += 1;
        if (walkable) {
          debugLog(
            `[physics] Registered walkable triangle surface "${object.name}".`,
            {
              vertices: object.geometry.getAttribute("position")?.count ?? 0,
              triangles: Math.floor(
                (object.geometry.getIndex()?.count ??
                  object.geometry.getAttribute("position")?.count ?? 0) / 3,
              ),
              bounds: {
                minX: Number(bounds.min.x.toFixed(2)),
                maxX: Number(bounds.max.x.toFixed(2)),
                minY: Number(bounds.min.y.toFixed(2)),
                maxY: Number(bounds.max.y.toFixed(2)),
                minZ: Number(bounds.min.z.toFixed(2)),
                maxZ: Number(bounds.max.z.toFixed(2)),
              },
            },
          );
        }
      } else {
        // Keep a failed walkable surface from becoming a hole in the level.
        // If an explicitly named ground/terrain mesh is shallow enough to be
        // represented by a catch surface, add a thin box at its top elevation.
        const isGroundMesh = /(^|[^a-z])(ground|terrain)([^a-z]|$)/i.test(
          object.name.replace(/([a-z0-9])([A-Z])/g, "$1_$2"),
        );
        if (walkable && isGroundMesh && size.y <= 10) {
          const thickness = FLAT_WALKABLE_THICKNESS;
          physics.addStaticBox(
            sectorId,
            new THREE.Vector3(
              (bounds.min.x + bounds.max.x) * 0.5,
              bounds.max.y - thickness * 0.5,
              (bounds.min.z + bounds.max.z) * 0.5,
            ),
            new THREE.Vector3(size.x * 0.5, thickness * 0.5, size.z * 0.5),
            CollisionLayer.WalkableSurface,
            material,
          );
          result.boxColliders += 1;
          console.warn(
            `[physics] Triangle collider failed for ground "${object.name}"; registered a thin top-surface fallback.`,
          );
        } else {
          result.skippedMeshes += 1;
          if (walkable) {
            console.error(
              `[physics] Walkable surface "${object.name}" could not be registered as a collider.`,
              { vertices: object.geometry.getAttribute("position")?.count ?? 0, bounds },
            );
          }
        }
      }
      return;
    }

    if (size.y < 0.5 || size.x > 30 || size.z > 30) return;
    physics.addStaticBox(
      sectorId,
      bounds.getCenter(new THREE.Vector3()),
      size.multiplyScalar(0.5),
      CollisionLayer.StaticEnvironment,
      material,
    );
    result.boxColliders += 1;
  });

  return result;
}

function isBuildingMesh(object: THREE.Object3D) {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (current.userData.ruinedCityBuildingId) return true;
  }
  return false;
}

function addMeshTriangles(
  physics: PhysicsWorld,
  mesh: THREE.Mesh,
  layer: CollisionLayer,
  material: { friction: number; restitution: number },
  sectorId: string,
) {
  const position = mesh.geometry.getAttribute("position");
  if (!position || position.count < 3 || position.count > MAX_TRIMESH_VERTICES) {
    return false;
  }

  const index = mesh.geometry.getIndex();
  const indexCount = index?.count ?? position.count;
  const triangleCount = Math.floor(indexCount / 3);
  if (triangleCount === 0) return false;

  const vertices = new Float32Array(position.count * 3);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    if (
      !Number.isFinite(vertex.x) ||
      !Number.isFinite(vertex.y) ||
      !Number.isFinite(vertex.z)
    ) {
      return false;
    }
    vertices[i * 3] = vertex.x;
    vertices[i * 3 + 1] = vertex.y;
    vertices[i * 3 + 2] = vertex.z;
  }

  const indices = new Uint32Array(triangleCount * 3);
  for (let i = 0; i < indices.length; i += 1) {
    indices[i] = index ? index.getX(i) : i;
  }

  physics.addStaticTrimesh(
    sectorId,
    vertices,
    indices,
    layer,
    material,
  );
  return true;
}
