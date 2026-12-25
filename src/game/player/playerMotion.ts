import * as THREE from "three";
import type { Collider } from "@dimforge/rapier3d-compat";
import type { WorldBounds } from "../physics/collision";
import type { PhysicsWorld } from "../physics/physicsWorld";
import { PlayerPhysicsController } from "../physics/playerPhysicsController";
import { debugLog } from "../core/debugLog";

/**
 * Connects the physics controller to the rendered player: fixed-step movement
 * and smoothing between physics steps.
 */
export class PlayerMotion {
  controller: PlayerPhysicsController | null = null;
  /** Whether the last physics step moved the player horizontally. */
  moved = false;

  private readonly previousPosition = new THREE.Vector3();
  private readonly currentPosition = new THREE.Vector3();
  private interpolationReady = false;
  private lastGrounded: boolean | null = null;
  private lastBlockedLogAt = 0;

  constructor(private readonly object: THREE.Object3D) {}

  create(physics: PhysicsWorld, bounds: WorldBounds) {
    this.controller = new PlayerPhysicsController(
      physics,
      this.object.position,
      bounds,
    );
    this.controller.syncObject(this.object);
    this.resetInterpolation();
  }

  /** Teleports the body to the object and hands control back to physics. */
  placeAtObject() {
    this.controller?.teleport(this.object.position, this.object.quaternion);
    this.controller?.setEnabled(true);
    this.resetInterpolation();
  }

  /** Snaps the object back to the latest physics position before simulating. */
  snapObjectToBody() {
    if (this.controller?.isEnabled) {
      this.object.position.copy(this.controller.position);
    }
  }

  step(
    direction: THREE.Vector3,
    speed: number,
    yaw: number,
    jumpPressed: boolean,
    delta: number,
    ignoredCollider: Collider | null,
  ) {
    const movement = this.controller?.step(
      direction,
      speed,
      yaw,
      jumpPressed,
      delta,
      ignoredCollider,
    );
    if (!movement) return { jumped: false };

    this.moved = movement.moved;
    if (import.meta.env.DEV) this.logDiagnostics(speed, movement);
    return { jumped: movement.jumped };
  }

  afterWorldStep() {
    const controller = this.controller;
    controller?.afterWorldStep();
    controller?.syncObject(this.object);
    if (controller?.isEnabled) {
      this.previousPosition.copy(this.currentPosition);
      this.currentPosition.copy(controller.position);
    }
  }

  interpolate(alpha: number) {
    if (this.controller?.isEnabled && this.interpolationReady) {
      this.object.position.lerpVectors(
        this.previousPosition,
        this.currentPosition,
        alpha,
      );
    }
  }

  dispose() {
    this.controller?.dispose();
  }

  private resetInterpolation() {
    if (!this.controller?.isEnabled) return;
    const position = this.controller.position;
    this.previousPosition.copy(position);
    this.currentPosition.copy(position);
    this.object.position.copy(position);
    this.interpolationReady = true;
  }

  private logDiagnostics(
    speed: number,
    movement: { moved: boolean; collisions: number; grounded: boolean; jumped: boolean },
  ) {
    if (
      speed > 0 &&
      !movement.moved &&
      movement.collisions > 0 &&
      performance.now() - this.lastBlockedLogAt > 1000
    ) {
      this.lastBlockedLogAt = performance.now();
      debugLog("[physics] Player input is being blocked by collision geometry.", {
        position: this.controller?.position.toArray().map((value) => Number(value.toFixed(2))),
        collisions: movement.collisions,
        grounded: movement.grounded,
      });
    }
    if (this.lastGrounded !== movement.grounded) {
      debugLog(`[physics] Player grounded: ${movement.grounded}.`);
      this.lastGrounded = movement.grounded;
    }
    if (movement.jumped) debugLog("[physics] Player jump started.");
  }
}
