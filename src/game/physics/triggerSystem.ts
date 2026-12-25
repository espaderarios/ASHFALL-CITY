import type { ColliderHandle } from "@dimforge/rapier3d-compat";
import { CollisionLayer } from "./collisionLayers";

export interface TriggerCallbacks {
  onEnter?: (actorId: string) => void;
  onStay?: (actorId: string) => void;
  onExit?: (actorId: string) => void;
}

interface ActorRecord {
  id: string;
  layer: CollisionLayer;
  ownerId?: string;
}

interface TriggerRecord {
  id: string;
  colliderHandle: ColliderHandle;
  acceptedLayers: Set<CollisionLayer>;
  callbacks: TriggerCallbacks;
  ownerId?: string;
}

interface OverlapRecord {
  trigger: TriggerRecord;
  actor: ActorRecord;
}

export class TriggerSystem {
  private readonly actors = new Map<ColliderHandle, ActorRecord>();
  private readonly triggers = new Map<ColliderHandle, TriggerRecord>();
  private readonly triggerIds = new Set<string>();
  private readonly overlaps = new Map<string, OverlapRecord>();

  registerActor(
    colliderHandle: ColliderHandle,
    id: string,
    layer: CollisionLayer,
    ownerId?: string,
  ) {
    if (this.actors.has(colliderHandle)) {
      throw new Error(`Collider ${colliderHandle} is already registered as an actor.`);
    }

    this.actors.set(colliderHandle, { id, layer, ownerId });
  }

  registerTrigger(
    colliderHandle: ColliderHandle,
    id: string,
    acceptedLayers: CollisionLayer[],
    callbacks: TriggerCallbacks,
    ownerId?: string,
  ) {
    if (this.triggerIds.has(id)) {
      throw new Error(`Trigger "${id}" is already registered.`);
    }
    if (acceptedLayers.length === 0) {
      throw new Error(`Trigger "${id}" must accept at least one collision layer.`);
    }

    this.triggerIds.add(id);
    this.triggers.set(colliderHandle, {
      id,
      colliderHandle,
      acceptedLayers: new Set(acceptedLayers),
      callbacks,
      ownerId,
    });
  }

  handleCollisionEvent(
    handleA: ColliderHandle,
    handleB: ColliderHandle,
    started: boolean,
  ) {
    const trigger = this.triggers.get(handleA) ?? this.triggers.get(handleB);
    if (!trigger) return;

    const actorHandle =
      trigger.colliderHandle === handleA ? handleB : handleA;
    const actor = this.actors.get(actorHandle);
    if (!actor || !trigger.acceptedLayers.has(actor.layer)) return;

    const key = `${trigger.colliderHandle}:${actorHandle}`;
    if (started) {
      if (this.overlaps.has(key)) return;
      this.overlaps.set(key, { trigger, actor });
      trigger.callbacks.onEnter?.(actor.id);
      return;
    }

    const overlap = this.overlaps.get(key);
    if (!overlap) return;
    this.overlaps.delete(key);
    overlap.trigger.callbacks.onExit?.(overlap.actor.id);
  }

  dispatchStay() {
    for (const { trigger, actor } of this.overlaps.values()) {
      trigger.callbacks.onStay?.(actor.id);
    }
  }

  unregisterOwner(ownerId: string) {
    for (const [handle, trigger] of this.triggers) {
      if (trigger.ownerId === ownerId) this.unregisterTrigger(handle);
    }
    for (const [handle, actor] of this.actors) {
      if (actor.ownerId === ownerId) this.unregisterActor(handle);
    }
  }

  unregisterTrigger(colliderHandle: ColliderHandle) {
    const trigger = this.triggers.get(colliderHandle);
    if (!trigger) return;

    for (const [key, overlap] of this.overlaps) {
      if (overlap.trigger !== trigger) continue;
      this.overlaps.delete(key);
      trigger.callbacks.onExit?.(overlap.actor.id);
    }
    this.triggers.delete(colliderHandle);
    this.triggerIds.delete(trigger.id);
  }

  unregisterActor(colliderHandle: ColliderHandle) {
    const actor = this.actors.get(colliderHandle);
    if (!actor) return;

    for (const [key, overlap] of this.overlaps) {
      if (overlap.actor !== actor) continue;
      this.overlaps.delete(key);
      overlap.trigger.callbacks.onExit?.(actor.id);
    }
    this.actors.delete(colliderHandle);
  }

  clear() {
    for (const [handle] of this.triggers) this.unregisterTrigger(handle);
    this.actors.clear();
  }
}
