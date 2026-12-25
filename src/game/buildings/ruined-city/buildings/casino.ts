import type { RuinedCityBuildingDefinition } from "../types";

/** Casino placement and collision settings. */
const casino: RuinedCityBuildingDefinition = {
  id: "casino",
  displayName: "Casino",
  sourceObjectName: "BLDG_Casino",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default casino;
