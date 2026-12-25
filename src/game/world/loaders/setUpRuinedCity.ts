import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeObject } from "../../core/disposeObject";
import {
  RUINED_CITY_ASSET,
  RUINED_CITY_ELEVATION_OFFSET,
  RUINED_CITY_GROUND_CLEARANCE,
  RUINED_CITY_SCALE,
} from "../../config";
import { isEnvironmentWalkableSurface } from "../environmentObjectRole";
import { makeDoubleSided } from "../meshUtils";
import { chooseRuinedCityPlacement, type AshfallPlacement } from "../ruinedCityPlacement";
import { createGroundSampler, findRuinedCityGround } from "./ruinedCityGround";
import { loadBusStop } from "./loadBusStop";
import { loadRuinedCityBuildings } from "./loadBuildings";
import { prepareEnvironmentMesh } from "./prepareEnvironmentMesh";
import type { LoadContext } from "./loadContext";
import { debugLog } from "../../core/debugLog";
import { instanceRepeatedVisualMeshes } from "../../rendering/instanceRepeatedVisualMeshes";

/** Places the loaded RuinedCity GLB, then loads its buildings and bus stop. */
export function setUpRuinedCity(
  context: LoadContext,
  gltf: GLTF,
  ashfall: AshfallPlacement,
) {
  const { world, liquids } = context;
  const townRoot = gltf.scene.getObjectByName("Sketchfab_model") ?? gltf.scene;

  // RuinedCity.glb has separate top-level branches for the town and
  // Liquid_water. Transforming only Sketchfab_model would leave the water at
  // the GLB's original transform, so wrap the whole GLTF scene and give every
  // sibling the same placement.
  const city = new THREE.Group();
  city.name = "RuinedCity_Placement";
  city.add(gltf.scene);
  city.scale.setScalar(RUINED_CITY_SCALE);
  city.rotation.y = Math.PI;
  city.updateMatrixWorld(true);

  liquids.register(city, {
    label: "RuinedCity",
    fixVisibility: true,
    infer: true,
  });

  const ground = findRuinedCityGround(city);
  if (!ground) {
    context.fail(
      "RuinedCity.glb ground selection failed. Check the console mesh-bounds report; a mesh named Ground or Walkable should now be selected even when it is smaller than the automatic size threshold.",
    );
    disposeObject(city);
    return;
  }

  const center = placeCity(city, ground, ashfall);
  makeDoubleSided(ground);
  ground.name = "RuinedCity_Walkable_Ground";
  const groundHeightAt = createGroundSampler(
    ground,
    center.y + RUINED_CITY_GROUND_CLEARANCE,
  );

  townRoot.name = "RuinedCity_Solid";
  world.ruinedCityMixer = playSceneClips(gltf);

  city.name = "RuinedCity_World";
  city.visible = true;
  city.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object.userData.isLiquid) return;
    prepareEnvironmentMesh(
      object,
      object === ground || isEnvironmentWalkableSurface(object),
      world,
    );
  });

  // Liquid_water is a separate animated branch. Batch only the static town
  // model, and only meshes under explicitly tagged Visual branches.
  const instancing = instanceRepeatedVisualMeshes(townRoot);
  if (instancing.batchesCreated > 0) {
    debugLog(
      `[render] Ruined City batched ${instancing.instancedObjects} repeated visual mesh(es) into ${instancing.batchesCreated} instanced batch(es); estimated ${instancing.drawCallsReduced} draw call(s) removed.`,
    );
  }

  context.environmentRoot.add(city);
  context.environmentRoot.updateMatrixWorld(true);
  liquids.refreshBounds();
  // Buildings are parented to the city so their Blender coordinates inherit
  // the same scale, rotation and placement.
  loadRuinedCityBuildings(context, city);
  context.streamMeshes(city, "RuinedCity", new Set([ground]));
  // Include the full footprint in the player limits and boundary colliders.
  context.includeBounds(new THREE.Box3().setFromObject(city));
  world.loaded.ruinedCity = true;
  context.reportAssetProgress(RUINED_CITY_ASSET, 1);
  context.refreshCameraCollisionMeshes();

  loadBusStop(context, { city, cityCenter: center, groundHeightAt });
  context.advanceStartup();
  debugLog("[world] Ruined City terrain ready; loading separate bus-stop asset.");
}

/** Moves the city so its ground is centred on the chosen spot. Returns that spot. */
function placeCity(
  city: THREE.Group,
  ground: THREE.Mesh,
  ashfall: AshfallPlacement,
) {
  ground.updateWorldMatrix(true, false);
  const initialBounds = new THREE.Box3().setFromObject(ground);
  const initialCenter = initialBounds.getCenter(new THREE.Vector3());
  const footprint = initialBounds.getSize(new THREE.Vector3());
  const chosen = chooseRuinedCityPlacement(ashfall, footprint.x, footprint.z);
  const target = new THREE.Vector3(
    chosen.x,
    chosen.y + RUINED_CITY_ELEVATION_OFFSET,
    chosen.z,
  );

  city.position.x += target.x - initialCenter.x;
  city.position.z += target.z - initialCenter.z;
  city.updateMatrixWorld(true);

  const groundTop = new THREE.Box3().setFromObject(ground).max.y;
  city.position.y += target.y + RUINED_CITY_GROUND_CLEARANCE - groundTop;
  city.updateMatrixWorld(true);
  return target;
}

/**
 * GLTFLoader does not play clips by itself. RuinedCity includes "Take 001" for
 * the water, which must be rooted at the original GLTF scene so its tracks
 * resolve.
 */
function playSceneClips(gltf: GLTF): THREE.AnimationMixer | null {
  const clips = gltf.animations ?? [];
  if (clips.length === 0) {
    console.warn("[animation] RuinedCity.glb contains no animation clips; water will remain static.");
    return null;
  }

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const started: string[] = [];
  for (const clip of clips) {
    if (clip.duration <= 0 || clip.tracks.length === 0) {
      console.warn(`[animation] Skipped empty RuinedCity clip "${clip.name}".`);
      continue;
    }
    const action = mixer.clipAction(clip);
    action.reset();
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(0.25);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.play();
    started.push(
      `${clip.name || "Unnamed"} (${clip.duration.toFixed(2)}s; ${clip.tracks.length} tracks)`,
    );
  }
  if (started.length > 0) {
    debugLog("[animation] RuinedCity scene animation playback started:", started);
  } else {
    console.warn("[animation] RuinedCity.glb contains clips, but none could be played.");
  }
  return mixer;
}
