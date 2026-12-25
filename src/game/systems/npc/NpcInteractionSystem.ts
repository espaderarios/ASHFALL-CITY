import * as THREE from "three";
import type { NpcInteractionPoint, NearbyNpcTarget } from "./npcTypes";

/**
 * Finds the closest interactable NPC using world-space distance.
 * This deliberately does not depend on Rapier triggers, so it can work with
 * NPCs loaded from separate GLBs and positioned by Blender Empty anchors.
 */
export class NpcInteractionSystem {
  constructor(private readonly getPoints: () => NpcInteractionPoint[]) {}

  findNearby(playerPosition: THREE.Vector3): NearbyNpcTarget | null {
    let nearest: NpcInteractionPoint | null = null;
    let nearestDistanceSquared = Number.POSITIVE_INFINITY;

    for (const point of this.getPoints()) {
      const verticalDistance = Math.abs(playerPosition.y - point.position.y);
      if (verticalDistance > 3) continue;

      const dx = playerPosition.x - point.position.x;
      const dz = playerPosition.z - point.position.z;
      const distanceSquared = dx * dx + dz * dz;
      const radius = Math.max(0.5, point.radius);

      if (
        distanceSquared <= radius * radius &&
        distanceSquared < nearestDistanceSquared
      ) {
        nearest = point;
        nearestDistanceSquared = distanceSquared;
      }
    }

    if (!nearest) return null;
    return {
      id: nearest.id,
      name: nearest.name,
      prompt: nearest.prompt,
    };
  }
}
