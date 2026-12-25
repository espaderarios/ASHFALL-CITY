import type { RuinedCityBuildingDefinition } from "../types";

/** Gym placement and collision settings. */
const gym: RuinedCityBuildingDefinition = {
  id: "gym",
  displayName: "Gym",
  sourceObjectName: "BLDG_Gym",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default gym;
