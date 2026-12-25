import type { RuinedCityBuildingDefinition } from "../types";


const carDealership: RuinedCityBuildingDefinition = {
  id: "car-dealership",
  displayName: "Car Dealership",
  sourceObjectName: "BLDG_CarDealership",
  assetPath: "/assets/buildings/RuinedCity/CarDealership.glb",
  // The anchor must exist in the already-loaded RuinedCity.glb. If it does
  // not, the loader safely falls back to loading this building during startup.
  proximityAnchorObjectName: "BLDG_CarDealership",
  proximityLoadRadius: 120,
  proximityUnloadRadius: 190,
  enabled: true,
  showDisplaySlotHelpers: true,
  displayVehicles: [
    {
      id: "slot-1",
      label: "Car 1",
      anchorObjectName: "Car1",
      asset: "/assets/vehicles/matiz.glb",
      scale: 3.1,
      driveForwardAxis: "-Z",
      rotationOffsetDegrees: { x: 0, y: 0, z: 0 },
    },
    {
      id: "slot-2",
      label: "Car 2",
      anchorObjectName: "Car2",
      asset: "/assets/vehicles/old car 1.glb",
      scale: 0.9,
      driveForwardAxis: "+Z",
      rotationOffsetDegrees: { x: 0, y: 0, z: 0 },
    },
    {
      id: "slot-3",
      label: "Car 3",
      anchorObjectName: "Car3",
      asset: "/assets/vehicles/old car 2.glb",
      scale: 2.5,
      driveForwardAxis: "-Z",
      rotationOffsetDegrees: { x: 0, y: 0, z: 0 },
    },
  ],
};

export default carDealership;
