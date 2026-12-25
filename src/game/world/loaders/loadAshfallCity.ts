import * as THREE from "three";
import { disposeObject } from "../../core/disposeObject";
import {
  shouldCastEnvironmentShadow,
  shouldReceiveEnvironmentShadow,
} from "../../config";
import {
  getEnvironmentObjectRole,
  isEnvironmentStairSurface,
  isEnvironmentWalkableSurface,
} from "../environmentObjectRole";
import { logWorldBounds } from "../groundPlacement";
import { getMeshMaterials, isColliderSized, toBuildingBounds, toWorldBounds } from "../meshUtils";
import type { AshfallPlacement } from "../ruinedCityPlacement";
import type { LoadContext } from "./loadContext";
import { debugLog } from "../../core/debugLog";
import { instanceRepeatedVisualMeshes } from "../../rendering/instanceRepeatedVisualMeshes";

const ASHFALL_CITY_ASSET = "/assets/environment/AshfallCity.glb";

export function loadAshfallCity(
  context: LoadContext,
  onPlaced: (placement: AshfallPlacement) => void,
): void {
  context.gltfLoader.load(
    ASHFALL_CITY_ASSET,
    (gltf) => {
      if (context.isDisposed()) {
        disposeObject(gltf.scene);
        return;
      }
      const reject = (message: string) => {
        console.error(message);
        context.fail(message);
        disposeObject(gltf.scene);
      };

      gltf.scene.updateMatrixWorld(true);
      context.liquids.register(gltf.scene, {
        label: "AshfallCity",
        fixVisibility: false,
        infer: false,
      });

      const ground = findGround(gltf.scene);
      if (!ground) {
        reject("AshfallCity.glb is missing a large, flat ground mesh.");
        return;
      }
      if (ground.bounds.isEmpty() || !Number.isFinite(ground.bounds.min.y)) {
        reject("AshfallCity.glb has invalid ground dimensions.");
        return;
      }

      // Align the top of the ground to y = 0.
      gltf.scene.position.y -= ground.bounds.max.y;
      gltf.scene.updateMatrixWorld(true);
      context.liquids.refreshBounds();
      pushBehindCoplanarMeshes(ground.mesh);

      const meshes = classifyMeshes(gltf.scene, ground.mesh);
      const visibleSize = meshes.environmentBounds.getSize(new THREE.Vector3());
      if (
        meshes.environmentBounds.isEmpty() ||
        !Number.isFinite(visibleSize.x) ||
        visibleSize.x <= 0 ||
        visibleSize.z <= 0
      ) {
        reject("AshfallCity.glb has invalid visible world dimensions.");
        return;
      }

      const { world } = context;
      context.includeBounds(meshes.environmentBounds);
      const hasUsableAuthoredColliders =
        meshes.authoredBoxCount > 0 || meshes.authoredMeshColliderCount > 0;
      world.hasAuthoredColliders = hasUsableAuthoredColliders;
      world.groundMesh = ground.mesh;
      world.walkableSurfaces.push(...meshes.walkableSurfaces);
      world.cameraCollisionMeshes.push(
        ...(hasUsableAuthoredColliders
          ? meshes.authoredCameraMeshes
          : meshes.automaticCameraMeshes),
      );
      context.refreshCameraCollisionMeshes();
      logClassification(meshes, hasUsableAuthoredColliders);

      context.environmentRoot.add(gltf.scene);
      context.environmentRoot.updateMatrixWorld(true);
      logWorldBounds("AshfallCity", gltf.scene);
      world.loaded.ashfallCity = true;

      // Capture placement before batching so the occupied-area analysis keeps
      // using the original per-object bounds.
      const placement = measurePlacement(gltf.scene, ground.mesh);
      const instancing = instanceRepeatedVisualMeshes(gltf.scene);
      if (instancing.batchesCreated > 0) {
        debugLog(
          `[render] Ashfall City batched ${instancing.instancedObjects} repeated visual mesh(es) into ${instancing.batchesCreated} instanced batch(es); estimated ${instancing.drawCallsReduced} draw call(s) removed.`,
        );
      }

      context.streamMeshes(gltf.scene, "AshfallCity", new Set([ground.mesh]));
      context.reportAssetProgress(ASHFALL_CITY_ASSET, 1);
      onPlaced(placement);
      context.advanceStartup();
    },
    (event) => {
      if (event.lengthComputable) {
        context.reportAssetProgress(ASHFALL_CITY_ASSET, event.loaded / event.total);
      }
    },
    (error) => {
      if (context.isDisposed()) return;
      console.error("Failed to load AshfallCity.glb.", error);
      context.fail(
        "Could not load AshfallCity.glb. Check the environment asset and network, then retry.",
      );
    },
  );
}

/** The largest large, flat mesh. */
function findGround(root: THREE.Object3D) {
  const candidates: { area: number; bounds: THREE.Box3; mesh: THREE.Mesh }[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (getEnvironmentObjectRole(object) === "collision") return;
    if (object.userData.isLiquid) return;
    const bounds = new THREE.Box3().setFromObject(object);
    const size = bounds.getSize(new THREE.Vector3());
    if (size.y <= 0.1 && size.x >= 10 && size.z >= 10) {
      candidates.push({ area: size.x * size.z, bounds, mesh: object });
    }
  });
  candidates.sort((a, b) => b.area - a.area);
  return candidates[0];
}

/** Stops the ground z-fighting with roads and pavements laid on top of it. */
function pushBehindCoplanarMeshes(mesh: THREE.Mesh) {
  const materials = getMeshMaterials(mesh).map((material) => {
    const clone = material.clone();
    clone.polygonOffset = true;
    clone.polygonOffsetFactor = 1;
    clone.polygonOffsetUnits = 1;
    return clone;
  });
  mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
}

/** Sets visibility and shadows from each mesh's role and collects gameplay data. */
function classifyMeshes(root: THREE.Object3D, groundMesh: THREE.Mesh) {
  const result = {
    environmentBounds: new THREE.Box3(),
    walkableSurfaces: [] as ReturnType<typeof toSurface>[],
    authoredCameraMeshes: [] as THREE.Mesh[],
    automaticCameraMeshes: [] as THREE.Mesh[],
    authoredSolidCount: 0,
    authoredCollisionCount: 0,
    authoredVisualCount: 0,
    authoredMeshColliderCount: 0,
    authoredBoxCount: 0,
    uncollidableSolidCount: 0,
  };

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.userData.isLiquid) return;

    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    const role = getEnvironmentObjectRole(object);
    // A wide, low mesh is land to stand on, whatever it is called. Without
    // this it gets no collider and the player and car sink into it.
    if (
      object !== groundMesh &&
      role !== "collision" &&
      role !== "trigger" &&
      size.x > 30 &&
      size.z > 30 &&
      size.y <= 30
    ) {
      object.userData.isTerrain = true;
      debugLog(`[world] Treating "${object.name}" as solid terrain.`);
    }
    const isWalkable = isEnvironmentWalkableSurface(object);
    const isGroundOrWalkable = object === groundMesh || isWalkable;
    const isBlockingSolid =
      role === "solid" && (!isWalkable || isEnvironmentStairSurface(object));
    const casts = () => !isWalkable && shouldCastEnvironmentShadow(size);
    const receives = () => shouldReceiveEnvironmentShadow(size, isGroundOrWalkable);

    if (
      object === groundMesh ||
      role === "solid" ||
      (role !== "collision" && isWalkable)
    ) {
      result.walkableSurfaces.push(toSurface(object, bounds));
    }
    if ((role === "collision" || isBlockingSolid) && isColliderSized(size)) {
      result.authoredCameraMeshes.push(object);
    }

    if (role === "solid") {
      result.authoredSolidCount += 1;
      object.visible = true;
      object.castShadow = casts();
      object.receiveShadow = receives();
      result.environmentBounds.union(bounds);
      if (!isColliderSized(size)) result.uncollidableSolidCount += 1;
      else if (isBlockingSolid) result.authoredMeshColliderCount += 1;
      return;
    }

    if (role === "collision") {
      result.authoredCollisionCount += 1;
      object.visible = false;
      object.castShadow = false;
      object.receiveShadow = false;
      if (isColliderSized(size)) result.authoredBoxCount += 1;
      return;
    }

    if (role === "trigger") {
      object.visible = false;
      return;
    }

    object.visible = true;
    object.receiveShadow = receives();
    result.environmentBounds.union(bounds);
    if (role === "visual") {
      result.authoredVisualCount += 1;
      object.castShadow = casts();
      return;
    }

    if (size.y < 0.5 || size.x > 30 || size.z > 30) return;
    object.castShadow = casts();
    result.automaticCameraMeshes.push(object);
  });

  return result;
}

function toSurface(mesh: THREE.Mesh, bounds: THREE.Box3) {
  return { mesh, bounds: toBuildingBounds(bounds) };
}

function logClassification(
  meshes: ReturnType<typeof classifyMeshes>,
  hasUsableAuthoredColliders: boolean,
) {
  const hasAuthoredCollisionMeshes =
    meshes.authoredSolidCount > 0 || meshes.authoredCollisionCount > 0;
  if (hasAuthoredCollisionMeshes && !hasUsableAuthoredColliders) {
    console.warn(
      "[world] Found solid or collision-only meshes, but none have valid 3D bounds; using automatic environment collision instead.",
    );
  }
  debugLog(
    `[world] Detected ${meshes.authoredSolidCount} solid, ${meshes.authoredVisualCount} visual, and ${meshes.authoredCollisionCount} collision-only meshes; using ${
      meshes.authoredBoxCount + meshes.authoredMeshColliderCount
    } ${
      hasUsableAuthoredColliders ? "authored" : "automatic"
    } collision shapes (${meshes.authoredMeshColliderCount} mesh-accurate); kept ${meshes.uncollidableSolidCount} flat or oversized tagged meshes visible.`,
  );
}

/**
 * Records where AshfallCity is built up so the Ruined City can be dropped into
 * its emptiest area.
 */
function measurePlacement(
  root: THREE.Object3D,
  groundMesh: THREE.Mesh,
): AshfallPlacement {
  const groundBounds = new THREE.Box3().setFromObject(groundMesh);
  const occupied: AshfallPlacement["occupied"] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object === groundMesh) return;
    if (!object.visible || getEnvironmentObjectRole(object) === "trigger") return;
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    if (size.y < 0.3 || size.x > 250 || size.z > 250) return;
    occupied.push(toWorldBounds(box));
  });
  return {
    groundTopY: groundBounds.max.y,
    bounds: toWorldBounds(groundBounds),
    occupied,
  };
}
