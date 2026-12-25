import type { RuinedCityBuildingDefinition } from "../types";

/** Pawn shop placement and collision settings. */
const pawnShop: RuinedCityBuildingDefinition = {
  id: "pawn-shop",
  displayName: "Pawn Shop",
  sourceObjectName: "BLDG_PawnShop",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default pawnShop;
