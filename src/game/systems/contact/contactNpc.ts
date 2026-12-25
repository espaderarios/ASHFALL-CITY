import * as THREE from "three";
import type { Collider } from "@dimforge/rapier3d-compat";
import { createContact } from "../../entities/characters";
import { CollisionLayer } from "../../physics/collisionLayers";
import type { PhysicsWorld } from "../../physics/physicsWorld";
import type { SpawnPoint } from "../../world/loaders/loadContext";

interface ContactCallbacks {
  onEnterRange: (actorId: string) => void;
  onLeaveRange: (actorId: string) => void;
}

/** The fixer waiting near the spawn point. */
export class ContactNpc {
  private readonly object: THREE.Group;
  private collider: Collider | null = null;
  /** Ground height under the contact; the idle bob is applied on top of it. */
  private groundY = 0;

  constructor(scene: THREE.Scene) {
    this.object = createContact(scene, new THREE.Vector3(-1.5, 0, 23.5));
  }

  get hasPhysics() {
    return this.collider !== null;
  }

  placeNear({ position, rotation, groundHeightAt }: SpawnPoint) {
    const offset = new THREE.Vector3(2.8, 0, -1.2).applyQuaternion(rotation);
    this.object.position.copy(position).add(offset);
    this.groundY =
      groundHeightAt(this.object.position.x, this.object.position.z) ?? position.y;
    this.object.position.y = this.groundY;
    this.object.updateMatrixWorld(true);
  }

  registerPhysics(physics: PhysicsWorld, { onEnterRange, onLeaveRange }: ContactCallbacks) {
    if (this.collider) return;
    const { x, z } = this.object.position;
    const body = physics.createFixedBody(new THREE.Vector3(x, this.groundY, z));
    this.collider = physics.addActorCollider(
      body,
      physics.api.ColliderDesc.capsule(0.35, 0.28)
        .setTranslation(0, 0.63, 0)
        .setFriction(0),
      "contact-npc",
      CollisionLayer.NPC,
      "scene-actors",
    );
    physics.addTriggerCollider(
      body,
      physics.api.ColliderDesc.cuboid(2.35, 1.25, 2.35).setTranslation(0, 1.05, 0),
      "contact-interaction",
      [CollisionLayer.Player],
      { onEnter: onEnterRange, onExit: onLeaveRange },
      "scene-actors",
    );
  }

  update(timeMs: number) {
    this.object.position.y = this.groundY + Math.sin(timeMs * 0.002) * 0.035;
    const marker = this.object.getObjectByName("Contact_Objective_Marker");
    if (marker) {
      marker.position.y = 2.45 + Math.sin(timeMs * 0.0025) * 0.12;
      marker.rotation.y = timeMs * 0.0008;
    }
    const ring = this.object.getObjectByName("Contact_Objective_Ring");
    if (ring) {
      const pulse = 1 + Math.sin(timeMs * 0.003) * 0.06;
      ring.scale.setScalar(pulse);
    }
  }
}
