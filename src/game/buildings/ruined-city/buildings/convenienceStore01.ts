import type { RuinedCityBuildingDefinition } from "../types";

/** Convenience store 01. */
const convenienceStore01: RuinedCityBuildingDefinition = {
  id: "convenience-store-01",
  displayName: "Convenience Store 01",
  sourceObjectName: "BLDG_ConvenienceStore_01",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default convenienceStore01;
