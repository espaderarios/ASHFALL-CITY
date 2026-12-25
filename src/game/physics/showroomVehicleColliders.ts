import * as THREE from "three";
import type { Collider } from "@dimforge/rapier3d-compat";
import { CollisionLayer } from "./collisionLayers";
import type { PhysicsWorld } from "./physicsWorld";
import { debugLog } from "../core/debugLog";

/**
 * Static solid colliders for the unpurchased cars in the showroom.
 * When a car is bought, remove its static collider before VehicleSystem
 * registers the same model as a kinematic drivable vehicle.
 */
export class ShowroomVehicleColliders {
  private physics: PhysicsWorld | null = null;
  private readonly pending = new Map<THREE.Object3D, string>();
  private readonly registered = new Map<THREE.Object3D, Collider>();

  add(root: THREE.Object3D, id: string) {
    if (this.registered.has(root) || this.pending.has(root)) return;
    if (!this.physics) {
      this.pending.set(root, id);
      return;
    }

    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(root);
    if (bounds.isEmpty()) {
      console.warn(`[physics] Showroom vehicle "${id}" has no measurable bounds; no collider was created.`);
      return;
    }
    const size = bounds.getSize(new THREE.Vector3());
    if (
      !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) ||
      size.x < 0.1 || size.y < 0.1 || size.z < 0.1
    ) {
      console.warn(`[physics] Showroom vehicle "${id}" has invalid bounds; no collider was created.`, size);
      return;
    }

    const collider = this.physics.addStaticBox(
      "ashfall-city",
      bounds.getCenter(new THREE.Vector3()),
      size.multiplyScalar(0.5),
      CollisionLayer.Vehicle,
      { friction: 0.85, restitution: 0 },
    );
    this.registered.set(root, collider);
    debugLog(`[physics] Registered solid showroom vehicle collider "${id}".`);
  }

  /** Remove the showroom-only collider so the purchased car can be driven. */
  remove(root: THREE.Object3D): boolean {
    this.pending.delete(root);
    const collider = this.registered.get(root);
    if (!collider || !this.physics) return false;
    this.physics.world.removeCollider(collider, true);
    this.registered.delete(root);
    debugLog(`[physics] Removed static showroom collider for purchased vehicle "${root.name}".`);
    return true;
  }

  /** Call once the static environment colliders exist. */
  attach(physics: PhysicsWorld) {
    this.physics = physics;
    const pending = [...this.pending];
    this.pending.clear();
    for (const [root, id] of pending) this.add(root, id);
  }
}
