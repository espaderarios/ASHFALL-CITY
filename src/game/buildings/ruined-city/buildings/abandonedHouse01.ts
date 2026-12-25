import type { RuinedCityBuildingDefinition } from "../types";

/** Residential building 01. Duplicate this file for additional houses. */
const abandonedHouse01: RuinedCityBuildingDefinition = {
  id: "abandoned-house-01",
  displayName: "Abandoned House 01",
  sourceObjectName: "BLDG_AbandonedHouse_01",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default abandonedHouse01;
