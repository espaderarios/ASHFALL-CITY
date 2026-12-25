import type { RuinedCityBuildingDefinition } from "../types";

/** Residential building 02. Duplicate this file for additional houses. */
const abandonedHouse02: RuinedCityBuildingDefinition = {
  id: "abandoned-house-02",
  displayName: "Abandoned House 02",
  sourceObjectName: "BLDG_AbandonedHouse_02",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default abandonedHouse02;
