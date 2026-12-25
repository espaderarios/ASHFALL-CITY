import * as THREE from "three";
import type {
  Collider,
  KinematicCharacterController,
  RigidBody,
} from "@dimforge/rapier3d-compat";
import { CollisionLayer, collisionGroupsFor } from "./collisionLayers";
import { PhysicsWorld } from "./physicsWorld";
import type { WorldBounds } from "./collision";

export const PLAYER_PHYSICS_CONFIG = {
  capsuleRadius: 0.4,
  capsuleHalfHeight: 0.62,
  characterMass: 80,
  gravity: -24,
  terminalVelocity: -42,
  jumpSpeed: 7.8,
  airControl: 0.68,
  groundAcceleration: 26,
  groundBraking: 34,
  groundFriction: 18,
  airAcceleration: 8,
  airDrag: 0.35,
  jumpBufferSeconds: 0.14,
  coyoteTimeSeconds: 0.12,
  maxStepHeight: 0.28,
  maxWalkableSlopeDegrees: 50,
  minSlopeSlideDegrees: 55,
  groundSnapDistance: 0.12,
  colliderOffset: 0.02,
  swimAcceleration: 5.5,
  swimHorizontalDrag: 2.2,
  swimBuoyancy: 18,
  swimVerticalDamping: 8,
  swimMaxVerticalSpeed: 2.6,
} as const;

const CAPSULE_RADIUS = PLAYER_PHYSICS_CONFIG.capsuleRadius;
const CAPSULE_HALF_HEIGHT = PLAYER_PHYSICS_CONFIG.capsuleHalfHeight;
const CAPSULE_CENTER_Y = CAPSULE_RADIUS + CAPSULE_HALF_HEIGHT;
const COLLIDER_OFFSET = PLAYER_PHYSICS_CONFIG.colliderOffset;
const GRAVITY = PLAYER_PHYSICS_CONFIG.gravity;
const TERMINAL_VELOCITY = PLAYER_PHYSICS_CONFIG.terminalVelocity;
const JUMP_SPEED = PLAYER_PHYSICS_CONFIG.jumpSpeed;
const MAX_STEP_HEIGHT = PLAYER_PHYSICS_CONFIG.maxStepHeight;
const SNAP_TO_GROUND_DISTANCE = PLAYER_PHYSICS_CONFIG.groundSnapDistance;
const RECOVERY_OFFSETS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
] as const;

export interface PlayerPhysicsStep {
  grounded: boolean;
  moved: boolean;
  jumped: boolean;
  landed: boolean;
  /** Downward speed immediately before the landing was resolved (m/s). */
  landingImpactSpeed: number;
  collisions: number;
  verticalVelocity: number;
}

function moveVectorTowards(
  current: THREE.Vector3,
  target: THREE.Vector3,
  maxDelta: number,
  difference: THREE.Vector3,
) {
  // Reuse the caller's scratch vector instead of allocating target.clone()
  // every time the fixed-step controller updates acceleration.
  difference.copy(target).sub(current);
  const distance = difference.length();
  if (distance <= maxDelta || distance === 0) {
    current.copy(target);
    return;
  }
  current.addScaledVector(difference, maxDelta / distance);
}

export class PlayerPhysicsController {
  readonly body: RigidBody;
  readonly collider: Collider;
  readonly characterController: KinematicCharacterController;

  private grounded = false;
  private verticalVelocity = 0;
  private readonly horizontalVelocity = new THREE.Vector3();
  /** Reused scratch vectors for the 60 Hz movement calculations. */
  private readonly inputVector = new THREE.Vector3();
  private readonly desiredHorizontalVelocity = new THREE.Vector3();
  private readonly movementDifference = new THREE.Vector3();
  private jumpBufferRemaining = 0;
  private coyoteTimeRemaining = 0;
  private readonly lastSafePosition = new THREE.Vector3();
  private readonly worldBounds: WorldBounds;
  private readonly physics: PhysicsWorld;
  private enabled = true;
  private needsPositionValidation = false;
  private recoveryCount = 0;
  private swimTargetY: number | null = null;

  constructor(
    physics: PhysicsWorld,
    feetPosition: THREE.Vector3,
    worldBounds: WorldBounds,
  ) {
    this.physics = physics;
    this.worldBounds = worldBounds;
    this.body = physics.createKinematicBody(feetPosition);
    this.collider = physics.addActorCollider(
      this.body,
      physics.api.ColliderDesc.capsule(
        CAPSULE_HALF_HEIGHT,
        CAPSULE_RADIUS,
      )
        .setTranslation(0, CAPSULE_CENTER_Y, 0)
        .setFriction(0),
      "player",
      CollisionLayer.Player,
    );
    this.characterController = physics.world.createCharacterController(
      COLLIDER_OFFSET,
    );
    this.characterController.setUp({ x: 0, y: 1, z: 0 });
    // Let the player push properly configured dynamic props (crates, debris,
    // loose objects) instead of treating every dynamic body as immovable.
    this.characterController.setApplyImpulsesToDynamicBodies(true);
    this.characterController.setCharacterMass(
      PLAYER_PHYSICS_CONFIG.characterMass,
    );
    this.characterController.setMaxSlopeClimbAngle(
      THREE.MathUtils.degToRad(
        PLAYER_PHYSICS_CONFIG.maxWalkableSlopeDegrees,
      ),
    );
    this.characterController.setMinSlopeSlideAngle(
      THREE.MathUtils.degToRad(PLAYER_PHYSICS_CONFIG.minSlopeSlideDegrees),
    );
    this.characterController.enableAutostep(
      MAX_STEP_HEIGHT,
      CAPSULE_RADIUS * 0.55,
      false,
    );
    this.characterController.enableSnapToGround(SNAP_TO_GROUND_DISTANCE);
    this.lastSafePosition.copy(feetPosition);
    this.characterController.computeColliderMovement(
      this.collider,
      { x: 0, y: -SNAP_TO_GROUND_DISTANCE, z: 0 },
      physics.api.QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroupsFor(CollisionLayer.Player),
    );
    this.grounded = this.characterController.computedGrounded();
  }

  get isGrounded() {
    return this.grounded;
  }

  /**
   * While a swim target is set the character floats toward that feet height
   * instead of falling, and cannot jump. Pass null to resume normal gravity.
   */
  setSwimTarget(feetY: number | null) {
    const wasSwimming = this.swimTargetY !== null;
    this.swimTargetY = feetY;
    if (feetY !== null) {
      this.grounded = false;
      // updateSwimState supplies a new target every frame. Reset only on the
      // transition into water, otherwise the buoyancy spring loses all inertia.
      if (!wasSwimming) this.verticalVelocity = 0;
      this.coyoteTimeRemaining = 0;
      this.jumpBufferRemaining = 0;
    }
  }

  /** Height of the first walkable/solid surface below (x, fromY, z). */
  getGroundHeightBelow(
    x: number,
    fromY: number,
    z: number,
    maxDistance = 60,
  ): number | null {
    const ray = new this.physics.api.Ray(
      { x, y: fromY, z },
      { x: 0, y: -1, z: 0 },
    );
    const hit = this.physics.world.castRay(
      ray,
      maxDistance,
      true,
      this.physics.api.QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroupsFor(CollisionLayer.Player),
      this.collider,
      this.body,
    );
    if (!hit) return null;
    const result = hit as unknown as { timeOfImpact?: number; toi?: number };
    const distance = result.timeOfImpact ?? result.toi;
    return typeof distance === "number" ? fromY - distance : null;
  }

  get isEnabled() {
    return this.enabled;
  }

  get position() {
    const translation = this.body.translation();
    return new THREE.Vector3(translation.x, translation.y, translation.z);
  }

  get collisionCount() {
    return this.characterController.numComputedCollisions();
  }

  step(
    direction: THREE.Vector3,
    speed: number,
    yaw: number,
    jumpPressed: boolean,
    delta: number,
    ignoredCollider: Collider | null = null,
  ): PlayerPhysicsStep {
    if (!this.enabled) {
      return {
        grounded: this.grounded,
        moved: false,
        jumped: false,
        landed: false,
        landingImpactSpeed: 0,
        collisions: 0,
        verticalVelocity: this.verticalVelocity,
      };
    }

    const safeDelta = THREE.MathUtils.clamp(delta, 0, 1 / 20);
    if (this.swimTargetY !== null) {
      return this.stepSwimming(direction, speed, yaw, safeDelta, ignoredCollider);
    }

    const wasGrounded = this.grounded;
    if (jumpPressed) {
      this.jumpBufferRemaining = PLAYER_PHYSICS_CONFIG.jumpBufferSeconds;
    } else {
      this.jumpBufferRemaining = Math.max(0, this.jumpBufferRemaining - safeDelta);
    }

    if (this.grounded) {
      this.coyoteTimeRemaining = PLAYER_PHYSICS_CONFIG.coyoteTimeSeconds;
    } else {
      this.coyoteTimeRemaining = Math.max(0, this.coyoteTimeRemaining - safeDelta);
    }

    const jumped =
      this.jumpBufferRemaining > 0 &&
      (this.grounded || this.coyoteTimeRemaining > 0);
    if (jumped) {
      this.verticalVelocity = JUMP_SPEED;
      this.grounded = false;
      this.coyoteTimeRemaining = 0;
      this.jumpBufferRemaining = 0;
    }

    const input = this.inputVector.set(direction.x, 0, direction.z);
    if (input.lengthSq() > 1) input.normalize();
    const hasMoveInput = input.lengthSq() > 0.0001 && speed > 0;
    const desiredHorizontalVelocity = this.desiredHorizontalVelocity;
    if (hasMoveInput) {
      desiredHorizontalVelocity.copy(input).multiplyScalar(Math.max(0, speed));
    } else {
      desiredHorizontalVelocity.set(0, 0, 0);
    }

    if (this.grounded && !jumped) {
      const isReversing =
        hasMoveInput && this.horizontalVelocity.dot(desiredHorizontalVelocity) < -0.1;
      const acceleration = !hasMoveInput
        ? PLAYER_PHYSICS_CONFIG.groundFriction
        : isReversing
          ? PLAYER_PHYSICS_CONFIG.groundBraking
          : PLAYER_PHYSICS_CONFIG.groundAcceleration;
      moveVectorTowards(
        this.horizontalVelocity,
        desiredHorizontalVelocity,
        acceleration * safeDelta,
        this.movementDifference,
      );
    } else if (hasMoveInput) {
      moveVectorTowards(
        this.horizontalVelocity,
        desiredHorizontalVelocity,
        PLAYER_PHYSICS_CONFIG.airAcceleration * PLAYER_PHYSICS_CONFIG.airControl * safeDelta,
        this.movementDifference,
      );
    } else {
      this.horizontalVelocity.multiplyScalar(
        Math.exp(-PLAYER_PHYSICS_CONFIG.airDrag * safeDelta),
      );
    }

    if (this.verticalVelocity < 0 || jumped || !this.grounded) {
      this.verticalVelocity = Math.max(
        this.verticalVelocity + GRAVITY * safeDelta,
        TERMINAL_VELOCITY,
      );
    } else {
      this.verticalVelocity = 0;
    }

    const desiredMovement = {
      x: this.horizontalVelocity.x * safeDelta,
      y: this.verticalVelocity * safeDelta || (this.grounded ? -0.015 : 0),
      z: this.horizontalVelocity.z * safeDelta,
    };

    const filterPredicate = ignoredCollider
      ? (candidate: Collider) => candidate !== ignoredCollider
      : undefined;
    this.characterController.computeColliderMovement(
      this.collider,
      desiredMovement,
      this.physics.api.QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroupsFor(CollisionLayer.Player),
      filterPredicate,
    );
    const movement = this.characterController.computedMovement();
    const current = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: current.x + movement.x,
      y: current.y + movement.y,
      z: current.z + movement.z,
    });
    this.body.setNextKinematicRotation({
      x: 0,
      y: Math.sin(yaw / 2),
      z: 0,
      w: Math.cos(yaw / 2),
    });

    this.grounded = this.characterController.computedGrounded();
    const landed = !wasGrounded && this.grounded && this.verticalVelocity < 0;
    const landingImpactSpeed = landed ? Math.abs(this.verticalVelocity) : 0;
    if (this.grounded && this.verticalVelocity < 0) {
      this.verticalVelocity = 0;
      this.coyoteTimeRemaining = PLAYER_PHYSICS_CONFIG.coyoteTimeSeconds;
    }

    return {
      grounded: this.grounded,
      moved: Math.hypot(movement.x, movement.z) > 0.001,
      jumped,
      landed,
      landingImpactSpeed,
      collisions: this.characterController.numComputedCollisions(),
      verticalVelocity: this.verticalVelocity,
    };
  }

  private stepSwimming(
    direction: THREE.Vector3,
    speed: number,
    yaw: number,
    delta: number,
    ignoredCollider: Collider | null,
  ): PlayerPhysicsStep {
    const current = this.body.translation();
    const input = this.inputVector.set(direction.x, 0, direction.z);
    if (input.lengthSq() > 1) input.normalize();
    const hasMoveInput = input.lengthSq() > 0.0001 && speed > 0;
    if (hasMoveInput) {
      input.multiplyScalar(Math.max(0, speed));
      moveVectorTowards(
        this.horizontalVelocity,
        input,
        PLAYER_PHYSICS_CONFIG.swimAcceleration * delta,
        this.movementDifference,
      );
    } else {
      this.horizontalVelocity.multiplyScalar(
        Math.exp(-PLAYER_PHYSICS_CONFIG.swimHorizontalDrag * delta),
      );
    }

    // A spring-damper buoyancy model gives the character a little inertia
    // instead of teleporting to a fixed water height each frame.
    const targetY = this.swimTargetY ?? current.y;
    const heightError = targetY - current.y;
    const buoyancyAcceleration =
      heightError * PLAYER_PHYSICS_CONFIG.swimBuoyancy -
      this.verticalVelocity * PLAYER_PHYSICS_CONFIG.swimVerticalDamping;
    this.verticalVelocity = THREE.MathUtils.clamp(
      this.verticalVelocity + buoyancyAcceleration * delta,
      -PLAYER_PHYSICS_CONFIG.swimMaxVerticalSpeed,
      PLAYER_PHYSICS_CONFIG.swimMaxVerticalSpeed,
    );
    if (Math.abs(heightError) < 0.015 && Math.abs(this.verticalVelocity) < 0.08) {
      this.verticalVelocity = 0;
    }

    const filterPredicate = ignoredCollider
      ? (candidate: Collider) => candidate !== ignoredCollider
      : undefined;
    this.characterController.computeColliderMovement(
      this.collider,
      {
        x: this.horizontalVelocity.x * delta,
        y: this.verticalVelocity * delta,
        z: this.horizontalVelocity.z * delta,
      },
      this.physics.api.QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroupsFor(CollisionLayer.Player),
      filterPredicate,
    );
    const movement = this.characterController.computedMovement();
    this.body.setNextKinematicTranslation({
      x: current.x + movement.x,
      y: current.y + movement.y,
      z: current.z + movement.z,
    });
    this.body.setNextKinematicRotation({
      x: 0,
      y: Math.sin(yaw / 2),
      z: 0,
      w: Math.cos(yaw / 2),
    });
    this.grounded = false;
    return {
      grounded: false,
      moved: Math.hypot(movement.x, movement.z) > 0.001,
      jumped: false,
      landed: false,
      landingImpactSpeed: 0,
      collisions: this.characterController.numComputedCollisions(),
      verticalVelocity: this.verticalVelocity,
    };
  }

  afterWorldStep() {
    if (!this.enabled) return;
    const feet = this.position;
    if (
      !this.isInsidePlayableBounds(feet) ||
      (this.needsPositionValidation && !this.isPositionFree(feet))
    ) {
      this.needsPositionValidation = false;
      const recoveryPosition = this.findRecoveryPosition(feet);
      if (recoveryPosition) {
        this.teleport(recoveryPosition, this.getObjectRotation());
        this.recoveryCount += 1;
        console.warn(
          `[physics] Recovered the player from an invalid overlap (recovery ${this.recoveryCount}).`,
        );
        return;
      }

      if (
        this.isInsidePlayableBounds(this.lastSafePosition) &&
        this.isPositionFree(this.lastSafePosition)
      ) {
        this.teleport(this.lastSafePosition, this.getObjectRotation());
        this.recoveryCount += 1;
        console.warn(
          `[physics] Restored the player to the last safe position (recovery ${this.recoveryCount}).`,
        );
      }
      return;
    }

    this.needsPositionValidation = false;
    if (this.grounded) this.lastSafePosition.copy(feet);
  }

  syncObject(object: THREE.Object3D) {
    if (!this.enabled) return;
    const translation = this.body.translation();
    object.position.set(translation.x, translation.y, translation.z);
  }

  teleport(position: THREE.Vector3, rotation?: THREE.Quaternion) {
    const rapierPosition = { x: position.x, y: position.y, z: position.z };
    this.body.setTranslation(rapierPosition, true);
    this.body.setNextKinematicTranslation(rapierPosition);
    if (rotation) {
      const rapierRotation = {
        x: rotation.x,
        y: rotation.y,
        z: rotation.z,
        w: rotation.w,
      };
      this.body.setRotation(rapierRotation, true);
      this.body.setNextKinematicRotation(rapierRotation);
    }
    this.verticalVelocity = 0;
    this.horizontalVelocity.set(0, 0, 0);
    this.jumpBufferRemaining = 0;
    this.coyoteTimeRemaining = 0;
    this.grounded = false;
    this.needsPositionValidation = true;
    this.lastSafePosition.copy(position);
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.collider.setEnabled(enabled);
    if (!enabled) {
      this.verticalVelocity = 0;
      this.horizontalVelocity.set(0, 0, 0);
      this.jumpBufferRemaining = 0;
      this.coyoteTimeRemaining = 0;
    }
  }

  isPositionFree(feetPosition: THREE.Vector3) {
    if (!this.isInsidePlayableBounds(feetPosition)) return false;
    const hit = this.physics.world.intersectionWithShape(
      {
        x: feetPosition.x,
        y: feetPosition.y + CAPSULE_CENTER_Y,
        z: feetPosition.z,
      },
      this.body.rotation(),
      this.collider.shape,
      this.physics.api.QueryFilterFlags.EXCLUDE_SENSORS,
      collisionGroupsFor(CollisionLayer.Player),
      this.collider,
      this.body,
    );
    return hit === null;
  }

  dispose() {
    this.physics.world.removeCharacterController(this.characterController);
    this.physics.triggers.unregisterActor(this.collider.handle);
    this.physics.world.removeRigidBody(this.body);
  }

  private isInsidePlayableBounds(position: THREE.Vector3) {
    return (
      Number.isFinite(position.x) &&
      Number.isFinite(position.y) &&
      Number.isFinite(position.z) &&
      position.x >= this.worldBounds.minX - CAPSULE_RADIUS &&
      position.x <= this.worldBounds.maxX + CAPSULE_RADIUS &&
      position.z >= this.worldBounds.minZ - CAPSULE_RADIUS &&
      position.z <= this.worldBounds.maxZ + CAPSULE_RADIUS &&
      position.y > -80 &&
      position.y < 120
    );
  }

  private findRecoveryPosition(position: THREE.Vector3) {
    for (const radius of [0.45, 0.9, 1.35]) {
      for (const [x, z] of RECOVERY_OFFSETS) {
        const candidate = new THREE.Vector3(
          position.x + x * radius,
          position.y,
          position.z + z * radius,
        );
        if (this.isPositionFree(candidate)) return candidate;
      }
    }
    return null;
  }

  private getObjectRotation() {
    const rotation = this.body.rotation();
    return new THREE.Quaternion(
      rotation.x,
      rotation.y,
      rotation.z,
      rotation.w,
    );
  }
}
