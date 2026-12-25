import type { RuinedCityBuildingDefinition } from "../types";

/** Warehouse placement and collision settings. */
const warehouse: RuinedCityBuildingDefinition = {
  id: "warehouse",
  displayName: "Warehouse",
  sourceObjectName: "BLDG_Warehouse",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default warehouse;
