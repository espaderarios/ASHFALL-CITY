import type { RuinedCityBuildingDefinition } from "../types";

/** Police station placement and collision settings. */
const policeStation: RuinedCityBuildingDefinition = {
  id: "police-station",
  displayName: "Police Station",
  sourceObjectName: "BLDG_PoliceStation",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
  // Leave undefined to keep Blender placement, or add a transform override.
};

export default policeStation;
