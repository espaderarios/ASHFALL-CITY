import * as THREE from "three";
import { disposeObject } from "../../core/disposeObject";
import {
  BUS_STOP_ASSET,
  BUS_STOP_PLATFORM_CLEARANCE,
  BUS_STOP_POSITION_OFFSET,
  BUS_STOP_ROTATION_DEGREES,
  BUS_STOP_SCALE,
} from "../../config";
import { isEnvironmentWalkableSurface } from "../environmentObjectRole";
import { makeDoubleSided } from "../meshUtils";
import { chooseBusStopSpawn } from "./busStopSpawn";
import { prepareEnvironmentMesh } from "./prepareEnvironmentMesh";
import type { LoadContext } from "./loadContext";
import { debugLog } from "../../core/debugLog";

interface BusStopSite {
  city: THREE.Object3D;
  cityCenter: THREE.Vector3;
  groundHeightAt: (x: number, z: number) => number | null;
}

export function loadBusStop(context: LoadContext, site: BusStopSite) {
  const { city, cityCenter, groundHeightAt } = site;

  // A marker inside RuinedCity.glb chooses where the stop belongs; without one
  // it goes at the configured city centre.
  const marker =
    city.getObjectByName("Bus_Stop_Anchor") ??
    city.getObjectByName("BusStop_Anchor") ??
    city.getObjectByName("Transit_Stop_Anchor");
  const anchor = marker
    ? marker.getWorldPosition(new THREE.Vector3())
    : cityCenter.clone();
  const groundY =
    groundHeightAt(anchor.x, anchor.z) ??
    groundHeightAt(cityCenter.x, cityCenter.z);
  if (groundY === null) {
    context.fail(
      "Could not find Ruined City ground beneath the bus-stop placement. Add a Bus_Stop_Anchor Empty inside RuinedCity.glb.",
    );
    return;
  }

  context.gltfLoader.load(
    BUS_STOP_ASSET,
    (gltf) => {
      if (context.isDisposed()) {
        disposeObject(gltf.scene);
        return;
      }

      const model = gltf.scene;
      const station = placeStation(model, anchor, groundY);
      if (!station) {
        console.error("RuinedCity_BusStop.glb contains no renderable geometry.");
        context.fail(
          "RuinedCity_BusStop.glb contains no usable geometry. Check the exported GLB.",
        );
        disposeObject(model);
        return;
      }
      context.environmentRoot.add(station);
      context.environmentRoot.updateMatrixWorld(true);
      // The platform and approach must always be inside the playable boundary.
      context.includeBounds(new THREE.Box3().setFromObject(station));

      const platform = findPlatform(model);
      if (platform) {
        platform.name = "Bus_Stop_Walkable_Platform";
        makeDoubleSided(platform);
      }

      const spawn = chooseBusStopSpawn({
        model,
        station,
        platform,
        groundY,
        groundHeightAt,
      });

      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        prepareEnvironmentMesh(
          object,
          object === platform || isEnvironmentWalkableSurface(object),
          context.world,
        );
      });
      context.streamMeshes(station, "BusStop", new Set(platform ? [platform] : []));
      context.setSpawnPoint({ ...spawn, groundHeightAt });

      context.world.loaded.busStop = true;
      context.reportAssetProgress(BUS_STOP_ASSET, 1);
      context.refreshCameraCollisionMeshes();
      context.advanceStartup();
      const { x, y, z } = spawn.position;
      debugLog(
        `[world] Separate bus-stop asset ready: ${BUS_STOP_ASSET}. Spawn=(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}).`,
      );
    },
    (event) => {
      if (event.lengthComputable) {
        context.reportAssetProgress(BUS_STOP_ASSET, event.loaded / event.total);
      }
    },
    (error) => {
      if (context.isDisposed()) return;
      console.error(`Failed to load ${BUS_STOP_ASSET}.`, error);
      context.fail(
        `Could not load ${BUS_STOP_ASSET}. Confirm the file is in public/assets/buildings/RuinedCity_BusStop.glb.`,
      );
    },
  );
}

/** Scales, rotates and grounds the model. Returns null if it has no geometry. */
function placeStation(
  model: THREE.Group,
  anchor: THREE.Vector3,
  groundY: number,
) {
  model.scale.setScalar(BUS_STOP_SCALE);
  model.rotation.set(
    THREE.MathUtils.degToRad(BUS_STOP_ROTATION_DEGREES.x),
    THREE.MathUtils.degToRad(BUS_STOP_ROTATION_DEGREES.y),
    THREE.MathUtils.degToRad(BUS_STOP_ROTATION_DEGREES.z),
  );
  model.updateMatrixWorld(true);

  const station = new THREE.Group();
  station.name = "RuinedCity_BusStop_Placement";
  station.add(model);
  station.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(station);
  if (bounds.isEmpty()) return null;

  const center = bounds.getCenter(new THREE.Vector3());
  station.position.set(
    anchor.x - center.x + BUS_STOP_POSITION_OFFSET.x,
    groundY + BUS_STOP_PLATFORM_CLEARANCE - bounds.min.y + BUS_STOP_POSITION_OFFSET.y,
    anchor.z - center.z + BUS_STOP_POSITION_OFFSET.z,
  );
  station.updateMatrixWorld(true);
  return station;
}

/** The largest flat mesh, preferring ones named platform/walkable/floor/ground. */
function findPlatform(model: THREE.Object3D): THREE.Mesh | null {
  const candidates: { area: number; explicit: boolean; mesh: THREE.Mesh }[] = [];
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    const explicit = /(platform|walkable|floor|ground)/i.test(object.name);
    if (
      size.x >= 0.8 && size.z >= 0.8 && size.y <= 0.8 &&
      (explicit || (size.x >= 1.5 && size.z >= 1.5))
    ) {
      candidates.push({ area: size.x * size.z, explicit, mesh: object });
    }
  });
  candidates.sort(
    (a, b) => Number(b.explicit) - Number(a.explicit) || b.area - a.area,
  );
  return candidates[0]?.mesh ?? null;
}
