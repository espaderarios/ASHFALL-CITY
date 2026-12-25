import type { RuinedCityBuildingDefinition } from "../types";

/** Apartment block 01. */
const apartmentBlock01: RuinedCityBuildingDefinition = {
  id: "apartment-block-01",
  displayName: "Apartment Block 01",
  sourceObjectName: "BLDG_ApartmentBlock_01",
  enabled: true,
  // Optional override (otherwise the Blender-authored transform is preserved):
  // transform: { position: { x: 0, y: 0, z: 0 }, rotationDegrees: { x: 0, y: 0, z: 0 }, scale: 1 },
};

export default apartmentBlock01;
