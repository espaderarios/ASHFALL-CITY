import type * as THREE from "three";

/** World-space location used to detect when the player is near an NPC. */
export interface NpcInteractionPoint {
  id: string;
  name: string;
  prompt: string;
  position: THREE.Vector3;
  radius: number;
}

/** Small UI-safe description of the NPC currently in interaction range. */
export interface NearbyNpcTarget {
  id: string;
  name: string;
  prompt: string;
}
