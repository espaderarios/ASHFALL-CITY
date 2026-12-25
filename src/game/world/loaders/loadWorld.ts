import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeObject } from "../../core/disposeObject";
import { RUINED_CITY_ASSET } from "../../config";
import type { AshfallPlacement } from "../ruinedCityPlacement";
import { loadAshfallCity } from "./loadAshfallCity";
import { setUpRuinedCity } from "./setUpRuinedCity";
import type { LoadContext } from "./loadContext";

/**
 * Loads the environment. The Ruined City is placed inside AshfallCity, so its
 * GLB is held back until AshfallCity has been measured.
 */
export function loadWorld(context: LoadContext) {
  let placement: AshfallPlacement | null = null;
  let waitingRuinedCity: GLTF | null = null;

  context.gltfLoader.load(
    RUINED_CITY_ASSET,
    (gltf) => {
      if (context.isDisposed()) {
        disposeObject(gltf.scene);
        return;
      }
      if (!placement) {
        waitingRuinedCity = gltf;
        return;
      }
      setUpRuinedCity(context, gltf, placement);
    },
    (event) => {
      if (event.lengthComputable) {
        context.reportAssetProgress(RUINED_CITY_ASSET, event.loaded / event.total);
      }
    },
    (error) => {
      if (context.isDisposed()) return;
      console.error("Failed to load RuinedCity.glb.", error);
      context.fail(
        "Could not load RuinedCity.glb. Place it at /assets/environment/RuinedCity.glb and verify it contains the ruined-town ground mesh. The separate bus stop is loaded from /assets/buildings/RuinedCity_BusStop.glb.",
      );
    },
  );

  loadAshfallCity(context, (result) => {
    placement = result;
    if (!waitingRuinedCity) return;
    const gltf = waitingRuinedCity;
    waitingRuinedCity = null;
    setUpRuinedCity(context, gltf, placement);
  });
}
