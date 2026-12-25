import type { RuinedCityBuildingDefinition } from "../types";

/** Bank placement and collision settings. */
const bank: RuinedCityBuildingDefinition = {
  id: "bank",
  displayName: "Bank",
  sourceObjectName: "BLDG_Bank",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default bank;
