import * as THREE from "three";
import { disposeObject } from "../../core/disposeObject";
import { RUINED_CITY_BUILDINGS } from "../../buildings/ruined-city/registry";
import type { RuinedCityBuildingDefinition } from "../../buildings/ruined-city/types";
import { shouldCastEnvironmentShadow, shouldReceiveEnvironmentShadow } from "../../config";
import { getEnvironmentObjectRole, isEnvironmentWalkableSurface } from "../environmentObjectRole";
import { isColliderSized, toBuildingBounds } from "../meshUtils";
import { addDisplayVehicleSlot } from "./displayVehicles";
import type { LoadContext } from "./loadContext";
import { debugLog } from "../../core/debugLog";
import { carDealerNpc } from "../../../data/npcs/carDealer";
import { loadNpcCharacter } from "../../systems/npc/loadNpcCharacter";
import { instanceRepeatedVisualMeshes } from "../../rendering/instanceRepeatedVisualMeshes";

const toRadians = (value: number) => THREE.MathUtils.degToRad(value);

function normalizeNodeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findNamedObject(root: THREE.Object3D, requestedName: string) {
  const exact = root.getObjectByName(requestedName);
  if (exact) return exact;

  const normalizedRequested = normalizeNodeName(requestedName);
  let match: THREE.Object3D | undefined;
  root.traverse((object) => {
    if (
      !match &&
      object.name &&
      normalizeNodeName(object.name) === normalizedRequested
    ) {
      match = object;
    }
  });
  return match;
}

function getProximityPosition(
  cityRoot: THREE.Object3D,
  definition: RuinedCityBuildingDefinition,
): THREE.Vector3 | null {
  const anchorName = definition.proximityAnchorObjectName;
  if (!anchorName) return null;

  const anchor = findNamedObject(cityRoot, anchorName);
  if (!anchor) return null;

  cityRoot.updateWorldMatrix(true, true);
  anchor.updateWorldMatrix(true, false);
  const bounds = new THREE.Box3().setFromObject(anchor);
  if (!bounds.isEmpty()) return bounds.getCenter(new THREE.Vector3());
  return anchor.getWorldPosition(new THREE.Vector3());
}

function applyBuildingTransform(
  object: THREE.Object3D,
  definition: RuinedCityBuildingDefinition,
) {
  const transform = definition.transform;
  if (!transform) return;

  if (transform.position) {
    object.position.set(
      transform.position.x,
      transform.position.y,
      transform.position.z,
    );
  }
  if (transform.rotationDegrees) {
    object.rotation.set(
      toRadians(transform.rotationDegrees.x),
      toRadians(transform.rotationDegrees.y),
      toRadians(transform.rotationDegrees.z),
      "XYZ",
    );
  }
  if (typeof transform.scale === "number") {
    object.scale.setScalar(transform.scale);
  } else if (transform.scale) {
    object.scale.set(
      transform.scale.x,
      transform.scale.y,
      transform.scale.z,
    );
  }
}

function applyBuildingRenderAndCollisionMetadata(
  root: THREE.Object3D,
  context: LoadContext,
  buildingName: string,
) {
  const protectedWalkableMeshes = new Set<THREE.Mesh>();
  let meshCount = 0;
  let hasAuthoredColliders = false;

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    meshCount += 1;
    const role = getEnvironmentObjectRole(object);
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    const walkable = isEnvironmentWalkableSurface(object);

    if (role === "solid" || role === "collision") {
      hasAuthoredColliders = true;
    }

    // Authored collision and trigger meshes are gameplay-only helpers.
    // They remain in the hierarchy for Rapier registration but are hidden.
    if (role === "collision" || role === "trigger") {
      object.visible = false;
    }

    object.castShadow =
      role !== "collision" &&
      role !== "trigger" &&
      !walkable &&
      shouldCastEnvironmentShadow(size);
    object.receiveShadow =
      role !== "collision" &&
      role !== "trigger" &&
      shouldReceiveEnvironmentShadow(size, walkable);

    if (walkable) {
      protectedWalkableMeshes.add(object);
      context.world.walkableSurfaces.push({
        mesh: object,
        bounds: toBuildingBounds(bounds),
      });
    }

    if ((role === "solid" || role === "collision") && isColliderSized(size)) {
      context.world.cameraCollisionMeshes.push(object);
    }
  });

  const instancing = instanceRepeatedVisualMeshes(root);
  if (instancing.batchesCreated > 0) {
    debugLog(
      `[render] ${buildingName} batched ${instancing.instancedObjects} repeated visual mesh(es) into ${instancing.batchesCreated} instanced batch(es); estimated ${instancing.drawCallsReduced} draw call(s) removed.`,
    );
  }

  context.streamMeshes(
    root,
    `RuinedCity building ${buildingName}`,
    protectedWalkableMeshes,
  );

  return { meshCount, hasAuthoredColliders };
}

function finishBuildingLoad(context: LoadContext) {
  if (context.isDisposed()) return;
  context.world.loaded.buildings = true;
  context.refreshCameraCollisionMeshes();
  context.advanceStartup();
}

function isObjectWithinRoot(object: THREE.Object3D, root: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current === root) return true;
    current = current.parent;
  }
  return false;
}

function releaseBuildingResources(
  context: LoadContext,
  assetRoot: THREE.Object3D,
  definition: RuinedCityBuildingDefinition,
): void {
  // Physics must be removed before the model is detached/disposed.
  context.unregisterAdditionalEnvironment(definition.id);
  context.unregisterStreamedMeshes(assetRoot);
  context.unregisterShowroomVehicles(definition.id);

  if (definition.id === "car-dealership") {
    context.unregisterNpc(carDealerNpc.id);
  }

  context.world.walkableSurfaces = context.world.walkableSurfaces.filter(
    (surface) => !isObjectWithinRoot(surface.mesh, assetRoot),
  );
  context.world.cameraCollisionMeshes = context.world.cameraCollisionMeshes.filter(
    (mesh) => !isObjectWithinRoot(mesh, assetRoot),
  );

  assetRoot.parent?.remove(assetRoot);
  disposeObject(assetRoot);
  context.refreshCameraCollisionMeshes();
  context.liquids.refreshBounds();
  debugLog(`[streaming] Released ${definition.displayName} scene, collider, NPC, and asset resources.`);
}

function loadBuildingAsset(
  context: LoadContext,
  cityRoot: THREE.Object3D,
  definition: RuinedCityBuildingDefinition,
  onSettled: (release?: () => void) => void,
): void {
  const assetPath = definition.assetPath;
  if (!assetPath || context.isDisposed()) {
    onSettled();
    return;
  }

  context.reportAssetProgress(assetPath, 0);
  context.gltfLoader.load(
    assetPath,
    (gltf) => {
      if (context.isDisposed()) {
        disposeObject(gltf.scene);
        onSettled();
        return;
      }

      const assetRoot = gltf.scene;
      let releaseAsset: (() => void) | undefined;
      assetRoot.name = `RuinedCity_BuildingAsset_${definition.id}`;
      cityRoot.add(assetRoot);
      assetRoot.updateMatrixWorld(true);

      try {
        // Prefer the configured object when it exists; otherwise use the GLB
        // scene root as the building root.
        const namedBuildingRoot = findNamedObject(
          assetRoot,
          definition.sourceObjectName,
        );
        const buildingRoot = namedBuildingRoot ?? assetRoot;
        if (!namedBuildingRoot) {
          debugLog(
            `[buildings] ${definition.displayName}: did not find optional root "${definition.sourceObjectName}"; using the GLB scene root.`,
          );
        }

        applyBuildingTransform(buildingRoot, definition);
        buildingRoot.userData.ruinedCityBuildingId = definition.id;
        buildingRoot.userData.ruinedCityBuildingName = definition.displayName;
        buildingRoot.updateWorldMatrix(true, true);

        const bounds = new THREE.Box3().setFromObject(buildingRoot);
        if (!bounds.isEmpty()) context.includeBounds(bounds);

        const metadata = applyBuildingRenderAndCollisionMetadata(
          buildingRoot,
          context,
          definition.displayName,
        );

        // Resolve Car1/Car2/Car3 anchors and load the showroom vehicles.
        for (const slot of definition.displayVehicles ?? []) {
          addDisplayVehicleSlot(context, buildingRoot, assetRoot, slot, definition);
        }

        assetRoot.updateMatrixWorld(true);

        // The car dealer is a separate animated character positioned by the
        // NPC_CarDealer Empty in CarDealership.glb.
        if (definition.id === "car-dealership") {
          loadNpcCharacter(context, assetRoot, carDealerNpc);
        }

        // If this was proximity-loaded after Rapier initialized, register its
        // colliders now. During startup this safely does nothing; the initial
        // environment build will pick the asset up normally.
        context.registerAdditionalEnvironment(
          buildingRoot,
          metadata.hasAuthoredColliders,
          definition.id,
        );
        context.refreshCameraCollisionMeshes();
        context.liquids.refreshBounds();
        context.reportAssetProgress(assetPath, 1);
        let released = false;
        releaseAsset = () => {
          if (released) return;
          released = true;
          releaseBuildingResources(context, assetRoot, definition);
        };
        debugLog(
          `[buildings] Loaded ${definition.displayName} from ${assetPath}; ${metadata.meshCount} mesh(es) processed.`,
        );
      } catch (error) {
        console.error(
          `[buildings] Failed to prepare ${definition.displayName} from ${assetPath}.`,
          error,
        );
        // A failure may happen after mesh/physics registrations were added.
        // Run the same cleanup path so a partially prepared asset leaves no
        // stale collision, visibility, or gameplay references behind.
        releaseBuildingResources(context, assetRoot, definition);
        context.reportAssetProgress(assetPath, 1);
      } finally {
        onSettled(releaseAsset);
      }
    },
    (event) => {
      if (event.lengthComputable) {
        context.reportAssetProgress(assetPath, event.loaded / event.total);
      }
    },
    (error) => {
      if (context.isDisposed()) {
        onSettled();
        return;
      }
      console.error(
        `[buildings] Could not load ${assetPath} for ${definition.displayName}. Check the filename, capitalization, and public/R2 object path.`,
        error,
      );
      context.reportAssetProgress(assetPath, 1);
      onSettled();
    },
  );
}

/**
 * Loads enabled buildings from separate GLBs. Assets with a named proximity
 * anchor use a load/unload lifecycle; if the anchor is missing, the loader
 * safely falls back to startup loading instead of leaving the building absent.
 */
export function loadRuinedCityBuildings(
  context: LoadContext,
  cityRoot: THREE.Object3D,
): void {
  const definitions = RUINED_CITY_BUILDINGS.filter(
    (definition) => definition.enabled && Boolean(definition.assetPath),
  );

  const skippedDefinitions = RUINED_CITY_BUILDINGS.filter(
    (definition) => definition.enabled && !definition.assetPath,
  );
  if (skippedDefinitions.length > 0) {
    debugLog(
      `[buildings] Skipping ${skippedDefinitions.length} building(s) without individual assetPath values: ${skippedDefinitions.map((entry) => entry.displayName).join(", ")}.`,
    );
  }

  if (definitions.length === 0) {
    finishBuildingLoad(context);
    return;
  }

  const startupDefinitions: RuinedCityBuildingDefinition[] = [];
  for (const definition of definitions) {
    const proximityPosition = getProximityPosition(cityRoot, definition);
    const loadRadius = definition.proximityLoadRadius;

    if (proximityPosition && typeof loadRadius === "number" && loadRadius > 0) {
      const unloadRadius = Math.max(
        loadRadius + 1,
        definition.proximityUnloadRadius ?? loadRadius * 1.5,
      );
      context.registerProximityAsset(
        definition.id,
        proximityPosition,
        loadRadius,
        unloadRadius,
        definition.displayName,
        (settled) => {
          debugLog(
            `[streaming] Player reached ${definition.displayName}; loading ${definition.assetPath}.`,
          );
          loadBuildingAsset(context, cityRoot, definition, settled);
        },
        () => context.canUnloadProximityAsset(definition.id),
      );
      debugLog(
        `[streaming] Deferred ${definition.displayName} until within ${loadRadius} units of "${definition.proximityAnchorObjectName}"; release after ${unloadRadius} units.`,
      );
    } else {
      if (definition.proximityAnchorObjectName) {
        console.warn(
          `[streaming] Could not find proximity anchor "${definition.proximityAnchorObjectName}" for ${definition.displayName}; loading it during startup instead.`,
        );
      }
      startupDefinitions.push(definition);
    }
  }

  if (startupDefinitions.length === 0) {
    finishBuildingLoad(context);
    return;
  }

  let pendingLoads = startupDefinitions.length;
  const settleStartupLoad = () => {
    pendingLoads -= 1;
    if (pendingLoads <= 0) finishBuildingLoad(context);
  };

  for (const definition of startupDefinitions) {
    loadBuildingAsset(context, cityRoot, definition, settleStartupLoad);
  }
}
