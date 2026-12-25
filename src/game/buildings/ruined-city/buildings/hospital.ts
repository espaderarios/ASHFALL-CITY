import type { RuinedCityBuildingDefinition } from "../types";

/** Hospital placement, collision naming, and optional transform overrides. */
const hospital: RuinedCityBuildingDefinition = {
  id: "hospital",
  displayName: "Hospital",
  sourceObjectName: "BLDG_Hospital",
  enabled: true,
  // Leave undefined to keep Blender placement, or set position/rotation/scale:
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default hospital;
