import * as THREE from "three";
import type { VehiclePoints } from "./vehiclePoints";

export interface VehicleRecord {
  id: string;
  root: THREE.Object3D;
  points: VehiclePoints;
  driverOccupied: boolean;
  locked: boolean;
}

export interface NearbyVehicle {
  vehicle: VehicleRecord;
  distance: number;
}

export function findNearbyDriverDoor(
  playerPosition: THREE.Vector3,
  vehicles: VehicleRecord[],
  maxDistance = 1.8,
): NearbyVehicle | null {
  let nearest: NearbyVehicle | null = null;
  const anchorWorld = new THREE.Vector3();

  for (const vehicle of vehicles) {
    if (vehicle.driverOccupied || vehicle.locked) continue;

    vehicle.points.driverEntry.getWorldPosition(anchorWorld);
    const distance = playerPosition.distanceTo(anchorWorld);
    if (
      distance <= maxDistance &&
      (!nearest || distance < nearest.distance)
    ) {
      nearest = { vehicle, distance };
    }
  }

  return nearest;
}
