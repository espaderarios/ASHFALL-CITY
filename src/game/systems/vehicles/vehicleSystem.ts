import * as THREE from "three";
import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import {
  VEHICLE_ACCELERATION,
  VEHICLE_MAX_SPEED,
  VEHICLE_REVERSE_SPEED,
  VEHICLE_TURN_SPEED,
} from "../../entities/vehicle";
import {
  getWalkableSurfaceHeight,
  isVehicleWithinWorldBounds,
  type WalkableSurface,
  type WorldBounds,
} from "../../physics/collision";
import { CollisionLayer, collisionGroupsFor } from "../../physics/collisionLayers";
import type { PhysicsWorld } from "../../physics/physicsWorld";
import { BASE_GROUND_Y } from "../../physics/baseGround";
import { isEnvironmentWalkableSurface } from "../../world/environmentObjectRole";
import type { CharacterAnimator } from "../../player/characterAnimator";
import type { PlayerMotion } from "../../player/playerMotion";
import type { PlayerRig } from "../../player/playerRig";
import { disposeObject } from "../../core/disposeObject";
import { ObjectPool } from "../../core/ObjectPool";
import type { CharacterStateMachine } from "./characterState";
import { findNearbyDriverDoor, type VehicleRecord } from "./vehicleInteraction";
import { attachCharacterToSeat } from "./vehicleSeat";
import { getVehiclePoints } from "./vehiclePoints";
import { splitDriverDoorClips } from "./vehicleDoorClips";
import { VehicleTransition } from "./vehicleTransition";

/** Metres. Raise or lower the driver relative to the DriverSeat anchor. */
const SEAT_HEIGHT_OFFSET = 0;
const APPROACH_TIMEOUT_SECONDS = 4;
/** Height under the car that is ignored as an obstacle (floor, low kerbs). */
const VEHICLE_GROUND_CLEARANCE = 0.3;
/** Distance from the car's centre to its bumpers. */
const VEHICLE_PROBE_LENGTH = 2.28;
/** Ground rising more than this between centre and bumper is too steep to drive. */
const VEHICLE_MAX_RISE = 1.4;
/** How far above and below the car to look for ground. */
const GROUND_SEARCH_UP = 12;
const GROUND_SEARCH_DOWN = 100;
const VEHICLE_GRAVITY = 9.8;

/** Create the reusable amber beacon once instead of rebuilding its GPU resources. */
function createVehicleGuideMarker(): THREE.Group {
  const marker = new THREE.Group();
  marker.name = "VehicleGuideMarkerPoolItem";

  const gold = new THREE.MeshBasicMaterial({
    color: 0xf4b942,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const glow = new THREE.MeshBasicMaterial({
    color: 0xffcf63,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.08, 2.0, 10),
    glow,
  );
  beam.position.y = 1.1;

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 10), gold);
  tip.position.y = 2.35;

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 24), gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;

  marker.add(beam, tip, ring);
  marker.visible = false;
  return marker;
}

/** Restore the beacon's local transform before it is reused on another car. */
function resetVehicleGuideMarker(marker: THREE.Group): void {
  marker.name = "VehicleGuideMarkerPoolItem";
  marker.position.set(0, 0, 0);
  marker.quaternion.identity();
  marker.scale.set(1, 1, 1);
  marker.visible = false;
}

/** Normalize Blender action / glTF clip names for tolerant matching. */
function normalizeClipName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Resolve a front-left door animation even when the Blender action is not named
 * with the old hard-coded DOOR_Door_FL_*_Controller convention.
 */
function findDoorAction(
  actions: Map<string, THREE.AnimationAction>,
  open: boolean,
): THREE.AnimationAction | undefined {
  const exactName = open
    ? "DOOR_Door_FL_Open_Door_FL_Controller"
    : "DOOR_Door_FL_Close_Door_FL_Controller";
  const exact = actions.get(exactName);
  if (exact) return exact;

  const motionWords = open
    ? ["open", "opening", "opened", "unlock", "unlatch"]
    : ["close", "closing", "closed", "shut", "latch"];

  const candidates = [...actions.entries()]
    .map(([name, action]) => ({ name, action, normalized: normalizeClipName(name) }))
    .filter(({ normalized }) =>
      (normalized.includes("door") || normalized.includes("hinge")) &&
      motionWords.some((word) => normalized.includes(word)) &&
      !normalized.includes("wheel"),
    )
    .sort((a, b) => {
      const score = (name: string) =>
        (name.includes("frontleft") || name.includes("driverleft") || name.includes("doorfl") ? 5 : 0) +
        (name.includes("fl") ? 2 : 0) +
        (name.includes("door") ? 2 : 0) +
        (name.includes(open ? "open" : "close") ? 2 : 0);
      return score(b.normalized) - score(a.normalized);
    });

  return candidates[0]?.action;
}

/** Find wheel clips whose names use a different but recognizable convention. */
function findWheelActionName(
  actions: Map<string, THREE.AnimationAction>,
  wheel: string,
  motion: "gas" | "reverse" | "left" | "right",
): string | undefined {
  const exactName = motion === "left" || motion === "right"
    ? `CAR_${motion === "left" ? "Left" : "Right"}_Wheel_${wheel}_Controller`
    : `CAR_${motion === "gas" ? "Gas" : "Reverse"}_Wheel_${wheel}_Controller`;
  if (actions.has(exactName)) return exactName;

  const motionWords: Record<typeof motion, string[]> = {
    gas: ["gas", "drive", "forward", "rolling", "roll", "spin"],
    reverse: ["reverse", "backward", "back", "spin"],
    left: ["left", "steerleft"],
    right: ["right", "steerright"],
  };
  const wheelWords: Record<string, string[]> = {
    FL: ["fl", "frontleft"],
    FR: ["fr", "frontright"],
    RL: ["rl", "rearleft", "backleft"],
    RR: ["rr", "rearright", "backright"],
  };
  const candidates = [...actions.keys()].filter((name) => {
    const normalized = normalizeClipName(name);
    const hasWheel = normalized.includes("wheel");
    const hasPosition = (wheelWords[wheel] ?? [wheel.toLowerCase()]).some((word) =>
      normalized.includes(word),
    );
    const hasMotion = motionWords[motion].some((word) => normalized.includes(word));
    return hasWheel && hasPosition && hasMotion;
  });
  return candidates[0];
}

interface VehicleSystemOptions {
  scene: THREE.Scene;
  rig: PlayerRig;
  animator: CharacterAnimator;
  motion: PlayerMotion;
  state: CharacterStateMachine;
  clearMovementKeys: () => void;
  notify: (message: string) => void;
  getWalkableSurfaces: () => WalkableSurface[];
  getWorldBounds: () => WorldBounds | null;
  getPhysics: () => PhysicsWorld | null;
}

function isBuildingMesh(object: THREE.Object3D) {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (current.userData.ruinedCityBuildingId) return true;
  }
  return false;
}

/**
 * Entering, driving and leaving drivable vehicles.
 *
 * Purchased showroom cars are moved out of their display parent and registered
 * here. The same system then handles walking to the door, entering, driving,
 * exiting, vehicle animation clips, and the post-purchase guidance beacon.
 */
export class VehicleSystem {
  readonly vehicles: VehicleRecord[] = [];

  private readonly bodies = new Map<VehicleRecord, { body: RigidBody; collider: Collider }>();
  private readonly animationsByVehicle = new Map<VehicleRecord, { mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction> }>();
  private readonly transition = new VehicleTransition();
  private readonly yawAxis = new THREE.Vector3(0, 1, 0);
  private readonly guideDoorPosition = new THREE.Vector3();
  private current: VehicleRecord | null = null;
  private speed = 0;
  private fallSpeed = 0;
  private lastBlockedLogAt = 0;
  private approachElapsed = 0;
  private activeDoorAction: THREE.AnimationAction | null = null;
  private activeWheelActions = new Set<string>();
  private missingDoorWarnings = new Set<string>();
  private guidedVehicleId: string | null = null;
  private guideMarker: THREE.Group | null = null;
  private readonly guideMarkerPool = new ObjectPool<THREE.Group>(
    createVehicleGuideMarker,
    { initialSize: 0, maxSize: 1, onRelease: resetVehicleGuideMarker },
  );
  private guideArrivalNotified = false;

  constructor(private readonly options: VehicleSystemOptions) {}

  /**
   * Activates a purchased showroom car as a drivable vehicle. The model must
   * contain DriverSeat and DriverExit helper objects. DriverEntry is optional
   * because vehiclePoints.ts can derive it from DriverExit.
   */
  registerPurchasedVehicle(
    root: THREE.Object3D,
    vehicleId: string,
    clips: THREE.AnimationClip[] = [],
  ): boolean {
    if (this.vehicles.some((vehicle) => vehicle.id === vehicleId)) return true;

    let points: ReturnType<typeof getVehiclePoints>;
    try {
      root.updateWorldMatrix(true, true);
      points = getVehiclePoints(root);
    } catch (error) {
      console.error(`[vehicle] Cannot activate purchased vehicle "${vehicleId}".`, error);
      this.options.notify(
        "Purchase saved, but this car is missing DriverSeat or DriverExit helpers. Add those Empty anchors to its vehicle GLB before it can be driven.",
      );
      return false;
    }

    // Keep the same world transform but remove the 3x-scaled building parent.
    this.options.scene.attach(root);
    // Steering and the camera read rotation.y as the heading. The default XYZ
    // order folds it back past 90 degrees; YXZ keeps the full turn.
    root.rotation.reorder("YXZ");
    root.updateWorldMatrix(true, true);

    const record: VehicleRecord = {
      id: vehicleId,
      root,
      points,
      driverOccupied: false,
      locked: false,
    };
    this.vehicles.push(record);

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of clips) {
      if (!clip.name || clip.duration <= 0 || clip.tracks.length === 0) continue;
      if (actions.has(clip.name)) continue;
      actions.set(clip.name, mixer.clipAction(clip));
    }
    if (!findDoorAction(actions, true) || !findDoorAction(actions, false)) {
      for (const clip of splitDriverDoorClips(clips)) {
        actions.set(clip.name, mixer.clipAction(clip));
      }
    }
    this.animationsByVehicle.set(record, { mixer, actions });

    const physics = this.options.getPhysics();
    if (physics) this.registerPhysics(physics);

    console.info(`[vehicle] Purchased vehicle registered for driving: ${vehicleId}.`, {
      position: root.position.toArray(),
      clips: clips.map((clip) => clip.name),
      hasDoorOpen: actions.has("DOOR_Door_FL_Open_Door_FL_Controller"),
    });
    return true;
  }

  /** Add a visible amber beacon above the newly purchased vehicle. */
  guidePlayerToVehicle(vehicleId: string): boolean {
    const vehicle = this.vehicles.find((entry) => entry.id === vehicleId);
    if (!vehicle) return false;

    this.removeGuideMarker();
    const marker = this.guideMarkerPool.acquire();
    if (!marker) {
      if (import.meta.env.DEV) {
        console.warn("[vehicle] Guide marker pool is exhausted; cannot display another beacon.");
      }
      return false;
    }
    marker.name = `VehicleGuide_${vehicleId}`;
    marker.visible = true;

    const bounds = new THREE.Box3().setFromObject(vehicle.root);
    const topWorld = new THREE.Vector3(
      (bounds.min.x + bounds.max.x) * 0.5,
      bounds.max.y + 1.5,
      (bounds.min.z + bounds.max.z) * 0.5,
    );
    vehicle.root.updateWorldMatrix(true, false);
    marker.position.copy(vehicle.root.worldToLocal(topWorld));
    const rootScale = vehicle.root.getWorldScale(new THREE.Vector3());
    marker.scale.set(
      1 / Math.max(0.001, rootScale.x),
      1 / Math.max(0.001, rootScale.y),
      1 / Math.max(0.001, rootScale.z),
    );
    vehicle.root.add(marker);

    this.guideMarker = marker;
    this.guidedVehicleId = vehicleId;
    this.guideArrivalNotified = false;
    this.options.notify("Vehicle purchased. Follow the amber marker to your car.");
    return true;
  }

  /** Updates the beacon and tells the player when they reach the driver's door. */
  updateGuidance(playerPosition: THREE.Vector3) {
    if (!this.guidedVehicleId) return;
    const vehicle = this.vehicles.find((entry) => entry.id === this.guidedVehicleId);
    if (!vehicle) return;
    vehicle.points.driverEntry.getWorldPosition(this.guideDoorPosition);
    const distance = playerPosition.distanceTo(this.guideDoorPosition);
    if (distance <= 2.4 && !this.guideArrivalNotified) {
      this.guideArrivalNotified = true;
      this.removeGuideMarker();
      this.options.notify("Your vehicle is here. Press E beside the driver's door to enter.");
    }
  }

  /** Advances the mixers used for the purchased car's wheel and door animations. */
  updateAnimations(delta: number) {
    for (const entry of this.animationsByVehicle.values()) entry.mixer.update(delta);
  }

  dispose() {
    this.removeGuideMarker();
    this.guideMarkerPool.dispose((marker) => disposeObject(marker));
    for (const [vehicle, animation] of this.animationsByVehicle) {
      animation.mixer.stopAllAction();
      animation.mixer.uncacheRoot(vehicle.root);
    }
    this.animationsByVehicle.clear();
    this.bodies.clear();
    this.vehicles.length = 0;
  }

  private removeGuideMarker() {
    if (!this.guideMarker) return;
    const marker = this.guideMarker;
    this.guideMarker = null;
    marker.parent?.remove(marker);
    this.guideMarkerPool.release(marker);
  }

  /** The vehicle the camera should follow while seated. */
  get followRoot() {
    const { current } = this.options.state;
    return current === "seated" || current === "driving"
      ? this.current?.root
      : undefined;
  }

  get currentCollider() {
    return this.current ? this.bodies.get(this.current)?.collider ?? null : null;
  }

  get allBodiesRegistered() {
    return this.bodies.size === this.vehicles.length;
  }

  registerPhysics(physics: PhysicsWorld) {
    this.vehicles.forEach((record, index) => {
      if (this.bodies.has(record)) return;
      const body = physics.createKinematicBody(record.root.position);
      const { x, y, z, w } = record.root.quaternion;
      body.setRotation({ x, y, z, w }, true);
      const forwardAxis = (record.root.userData.driveForwardAxis as "-X" | "+X" | "-Z" | "+Z" | undefined) ?? "-X";
      const lengthOnZ = forwardAxis === "-Z" || forwardAxis === "+Z";
      const collider = physics.addActorCollider(
        body,
        physics.api.ColliderDesc.cuboid(lengthOnZ ? 1.1 : 2.28, 0.8, lengthOnZ ? 2.28 : 1.1)
          .setTranslation(0, 0.8, 0)
          .setFriction(0),
        `vehicle-${record.id || index}`,
        CollisionLayer.Vehicle,
        "scene-actors",
      );
      this.bodies.set(record, { body, collider });
    });
  }

  /** Before a physics step: move bodies to where the vehicle models are. */
  pushTransformsToBodies() {
    this.bodies.forEach(({ body }, record) => {
      const { x, y, z } = record.root.position;
      const rotation = record.root.quaternion;
      body.setNextKinematicTranslation({ x, y, z });
      body.setNextKinematicRotation({
        x: rotation.x,
        y: rotation.y,
        z: rotation.z,
        w: rotation.w,
      });
    });
  }

  /** After a physics step: move the vehicle models to their bodies. */
  pullTransformsFromBodies() {
    this.bodies.forEach(({ body }, record) => {
      const translation = body.translation();
      const rotation = body.rotation();
      record.root.position.set(translation.x, translation.y, translation.z);
      record.root.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    });
  }

  /** Starts walking to a nearby driver door. False if there is none. */
  tryEnter() {
    const { state, motion, rig, animator, notify } = this.options;
    if (!state.onFoot || !motion.controller?.isGrounded) return false;
    const nearby = findNearbyDriverDoor(rig.object.position, this.vehicles);
    if (!nearby) return false;

    if (!rig.visual) {
      notify("Dmitri is still loading. Try again in a moment.");
      return true;
    }

    notify("");
    this.current = nearby.vehicle;
    this.activeDoorAction = null;
    this.activeWheelActions.clear();
    this.current.driverOccupied = true;
    this.approachElapsed = 0;
    this.options.clearMovementKeys();
    state.set("approachingVehicle");
    animator.play("Walking", true);
    return true;
  }

  requestExit() {
    const { state, motion, rig, animator, scene, notify } = this.options;
    const vehicle = this.current;
    if (state.current !== "driving" || !vehicle) return;
    if (Math.abs(this.speed) > 0.5) {
      notify("Stop the car before exiting.");
      return;
    }
    if (!rig.visual) return;
    // Exit anchors can sit below the ground; put the feet just above the vehicle root.
    const groundY = vehicle.root.getWorldPosition(new THREE.Vector3()).y + 0.03;
    const anchorPosition = vehicle.points.driverExit.getWorldPosition(new THREE.Vector3());
    anchorPosition.y = groundY;
    const player = rig.object;
    const startPosition = player.getWorldPosition(new THREE.Vector3());
    const startRotation = player.getWorldQuaternion(new THREE.Quaternion());
    const rootMotion = animator.rootMotion("Exiting Car");

    this.transition.begin({
      entering: false,
      motion: rootMotion,
      reference: animator.hipsReference,
      startPosition,
      startRotation,
      seatPosition: startPosition,
      seatRotation: startRotation,
      exitPosition: anchorPosition,
      exitRotation: vehicle.points.driverExit.getWorldQuaternion(new THREE.Quaternion()),
    });

    if (!motion.controller?.isPositionFree(this.transition.destination)) {
      // Where the clip ends is blocked: try beside the door, then the exit anchor.
      const beside = vehicle.points.driverEntry.getWorldPosition(new THREE.Vector3());
      beside.y = groundY;
      const fallback = [beside, anchorPosition].find((spot) =>
        motion.controller?.isPositionFree(spot),
      );
      if (!fallback) {
        notify("The driver-side exit is blocked.");
        return;
      }
      this.transition.redirect(fallback);
    }

    notify("");
    scene.attach(player);
    player.position.copy(startPosition);
    player.quaternion.copy(startRotation);
    this.options.clearMovementKeys();
    state.set("exitingVehicle");
    this.speed = 0;
    this.updateWheels(0, 0);
    if (animator.has("Exiting Car")) {
      this.playDoor(true);
      animator.play("Exiting Car", false, 0.35);
    } else {
      // The prototype can use vehicles before a dedicated exit animation has
      // been exported. Complete the transition cleanly instead of logging a
      // missing-animation error or trapping the player in the seat.
      this.finishExit();
    }
  }

  /** Walks toward the driver door. True while the player should keep moving. */
  advanceApproach(delta: number, direction: THREE.Vector3) {
    const vehicle = this.current;
    if (!vehicle) {
      this.abortApproach();
      return false;
    }
    const { rig, animator } = this.options;
    const player = rig.object;

    this.approachElapsed += delta;
    const entryPosition = vehicle.points.driverEntry.getWorldPosition(new THREE.Vector3());
    if (this.approachElapsed > APPROACH_TIMEOUT_SECONDS) {
      if (import.meta.env.DEV) {
        const format = (vector: THREE.Vector3) =>
          [vector.x, vector.y, vector.z].map((value) => value.toFixed(2)).join(", ");
        console.warn(
          `[vehicle] Driver-door approach timed out at ${format(player.position)}; target ${format(entryPosition)}.`,
        );
      }
      this.abortApproach();
      return false;
    }

    const offsetX = entryPosition.x - player.position.x;
    const offsetZ = entryPosition.z - player.position.z;
    if (Math.hypot(offsetX, offsetZ) > 0.14) {
      direction.set(offsetX, 0, offsetZ).normalize();
      rig.rotateToward(Math.atan2(-offsetX, -offsetZ), delta);
      animator.play("Walking", true);
      return true;
    }

    const seat = vehicle.points.driverSeat.getWorldPosition(new THREE.Vector3());
    rig.rotateToward(
      Math.atan2(-(seat.x - entryPosition.x), -(seat.z - entryPosition.z)),
      delta,
    );
    this.beginEntry();
    return false;
  }

  /** Per-frame driving: throttle, steering and obstacle checks. */
  drive(delta: number, throttle: number, turnInput: number) {
    const { state, animator, getWalkableSurfaces } = this.options;
    if (state.current === "seated") state.set("driving");
    const vehicle = this.current;
    if (state.current !== "driving" || !vehicle) return;
    const root = vehicle.root;
    this.settleOnGround(root, delta);

    this.speed =
      throttle === 0
        ? this.speed * Math.exp(-1.7 * delta)
        : THREE.MathUtils.clamp(
            this.speed + throttle * VEHICLE_ACCELERATION * delta,
            -VEHICLE_REVERSE_SPEED,
            VEHICLE_MAX_SPEED,
          );
    if (Math.abs(this.speed) < 0.03) this.speed = 0;

    if (Math.abs(this.speed) > 0.05) {
      const steering =
        VEHICLE_TURN_SPEED * Math.min(Math.abs(this.speed) / 3, 1) * Math.sign(this.speed);
      root.rotation.y += turnInput * steering * delta;
    }

    const forwardAxis = (root.userData.driveForwardAxis as "-X" | "+X" | "-Z" | "+Z" | undefined) ?? "-X";
    const localForward = forwardAxis === "-X"
      ? new THREE.Vector3(-1, 0, 0)
      : forwardAxis === "+X"
        ? new THREE.Vector3(1, 0, 0)
        : forwardAxis === "-Z"
          ? new THREE.Vector3(0, 0, -1)
          : new THREE.Vector3(0, 0, 1);
    const step = localForward
      .applyAxisAngle(this.yawAxis, root.rotation.y)
      .multiplyScalar(this.speed * delta);
    const nextX = root.position.x + step.x;
    const nextZ = root.position.z + step.z;
    // Terrain is not a collider for the car (see canMoveTo), so the ground is
    // checked here, under the centre and under the leading bumper.
    const heading = step.lengthSq() > 0 ? step.clone().normalize() : step;
    const groundAhead = this.groundHeight(nextX, nextZ, root.position.y);
    const bumperHeight = this.groundHeight(
      nextX + heading.x * VEHICLE_PROBE_LENGTH,
      nextZ + heading.z * VEHICLE_PROBE_LENGTH,
      root.position.y,
    );
    const noGround = groundAhead === undefined || bumperHeight === undefined;
    const tooSteep =
      !noGround &&
      Math.max(groundAhead, bumperHeight) - root.position.y > VEHICLE_MAX_RISE;
    // Climb straight away; drops are handled by settleOnGround.
    const nextY = Math.max(root.position.y, groundAhead ?? root.position.y);
    const next = new THREE.Vector3(nextX, nextY, nextZ);

    if (noGround) {
      this.reportBlocked("no ground ahead", next);
      this.speed = 0;
    } else if (tooSteep) {
      this.reportBlocked("ground too steep", next);
      this.speed = 0;
    } else if (this.canMoveTo(vehicle, next, delta)) {
      root.position.copy(next);
    } else {
      this.speed = 0;
    }
    this.updateWheels(this.speed, turnInput);
    if (!animator.play("Driving", true)) animator.play("Idle", true);
  }

  /** Call after the character mixer has advanced, so root and pose match. */
  updateTransition() {
    const { state, rig, animator } = this.options;
    const entering = state.current === "enteringVehicle";
    if (!entering && state.current !== "exitingVehicle") return;

    const action = animator.get(entering ? "Opening Car" : "Exiting Car");
    if (action) this.transition.apply(rig.object, action.time);
  }

  onAnimationFinished(action: THREE.AnimationAction) {
    const { state, rig, animator } = this.options;
    const vehicle = this.current;
    if (!vehicle) return;

    if (
      animator.is(action, "Opening Car") &&
      state.current === "enteringVehicle" &&
      rig.visual
    ) {
      this.finishEntry();
    } else if (animator.is(action, "Exiting Car") && state.current === "exitingVehicle") {
      this.finishExit();
    }
  }

  private abortApproach() {
    const { state, animator, notify } = this.options;
    if (this.current) this.current.driverOccupied = false;
    this.current = null;
    state.set("idle");
    animator.play("Idle", true);
    notify("Could not reach the driver door. Move closer and try again.");
  }

  private beginEntry() {
    const { state, rig, animator, motion } = this.options;
    if (!this.current) {
      this.abortApproach();
      return;
    }

    const seat = this.current.points.driverSeat;
    const seatPosition = seat.getWorldPosition(new THREE.Vector3());
    seatPosition.y += SEAT_HEIGHT_OFFSET - animator.seatedHipsHeight;
    this.transition.begin({
      entering: true,
      motion: animator.rootMotion("Opening Car"),
      reference: animator.hipsReference,
      startPosition: rig.object.position,
      startRotation: rig.object.quaternion,
      seatPosition,
      seatRotation: seat.getWorldQuaternion(new THREE.Quaternion()),
    });

    state.set("enteringVehicle");
    this.playDoor(true);
    if (!animator.has("Opening Car")) {
      this.finishEntry();
      return;
    }
    animator.play("Walking", true);
    if (!animator.play("Opening Car", false)) {
      this.finishEntry();
      return;
    }
    motion.controller?.setEnabled(false);
  }

  private finishEntry() {
    const { state, rig, animator, motion } = this.options;
    const vehicle = this.current;
    if (!vehicle || !rig.visual) return;
    attachCharacterToSeat(
      rig.object,
      vehicle.points.driverSeat,
      animator.seatedHipsHeight - SEAT_HEIGHT_OFFSET,
    );
    motion.controller?.setEnabled(false);
    state.set("seated");
    if (!animator.play("Driving", true, 0.35)) animator.play("Idle", true);
    this.playDoor(false);
  }

  private finishExit() {
    const { state, rig, animator, motion } = this.options;
    const vehicle = this.current;
    if (!vehicle) return;
    rig.object.position.copy(this.transition.destination);
    rig.object.quaternion.copy(this.transition.destinationRotation);
    motion.controller?.setEnabled(true);
    this.playDoor(false);
    animator.play("Idle", true);
    rig.syncYawFromObject();
    motion.placeAtObject();
    vehicle.driverOccupied = false;
    this.current = null;
    state.set("idle");
  }

  /**
   * Ground height for the car: the highest of the terrain (even above the car)
   * and any floor the car can step onto. Roofs do not count as terrain.
   */
  private groundHeight(x: number, z: number, carY: number): number {
    const surfaces = this.options.getWalkableSurfaces();
    const search = (list: WalkableSurface[], up: number) =>
      getWalkableSurfaceHeight(x, z, carY, list, up, GROUND_SEARCH_DOWN);
    const terrain = surfaces.filter(
      ({ mesh }) => isEnvironmentWalkableSurface(mesh) && !isBuildingMesh(mesh),
    );
    const found = [
      search(terrain, GROUND_SEARCH_UP),
      search(surfaces, VEHICLE_MAX_RISE),
    ].filter((height): height is number => height !== undefined);
    if (found.length) return Math.max(...found);
    // Under everything: come back up. Off every mesh: use the base floor.
    return search(surfaces, GROUND_SEARCH_UP) ?? BASE_GROUND_Y;
  }

  /** Keeps the car on top of the ground: lifts it if under, drops it if above. */
  private settleOnGround(root: THREE.Object3D, delta: number) {
    const ground = this.groundHeight(root.position.x, root.position.z, root.position.y);
    if (ground === undefined || ground >= root.position.y) {
      root.position.y = ground ?? root.position.y;
      this.fallSpeed = 0;
      return;
    }
    this.fallSpeed += VEHICLE_GRAVITY * delta;
    root.position.y = Math.max(ground, root.position.y - this.fallSpeed * delta);
  }

  private canMoveTo(vehicle: VehicleRecord, next: THREE.Vector3, delta: number) {
    const physics = this.options.getPhysics();
    const entry = this.bodies.get(vehicle);
    const bounds = this.options.getWorldBounds();
    if (!physics || !entry || !bounds) return false;

    const root = vehicle.root;
    // The car's collider rests on the ground, so testing with it as-is counts
    // the floor as an obstacle and the car never moves. Test with a box whose
    // underside is raised by VEHICLE_GROUND_CLEARANCE instead.
    const half = (entry.collider.shape as InstanceType<typeof physics.api.Cuboid>).halfExtents;
    const queryHalfHeight = half.y - VEHICLE_GROUND_CLEARANCE / 2;
    const queryShape = new physics.api.Cuboid(half.x, queryHalfHeight, half.z);
    const queryLift = VEHICLE_GROUND_CLEARANCE + queryHalfHeight;
    const queryDelta = Math.max(delta, 0.001);
    const excludeSensors = physics.api.QueryFilterFlags.EXCLUDE_SENSORS;
    // The query box stays level, so any slope would hit it like a wall. The
    // ground is followed by height instead; only real obstacles block.
    const groups =
      (collisionGroupsFor(CollisionLayer.Vehicle) & ~CollisionLayer.WalkableSurface) >>> 0;
    const hit =
      physics.world.castShape(
        { x: root.position.x, y: root.position.y + queryLift, z: root.position.z },
        root.quaternion,
        {
          x: (next.x - root.position.x) / queryDelta,
          y: (next.y - root.position.y) / queryDelta,
          z: (next.z - root.position.z) / queryDelta,
        },
        queryShape,
        0.02,
        delta,
        true,
        excludeSensors,
        groups,
        entry.collider,
        entry.body,
      );
    if (hit) {
      this.reportBlocked("solid collider", next, hit.collider.translation());
      return false;
    }

    const overlapsAtTarget =
      physics.world.intersectionWithShape(
        { x: next.x, y: next.y + queryLift, z: next.z },
        root.quaternion,
        queryShape,
        excludeSensors,
        groups,
        entry.collider,
        entry.body,
      ) !== null;
    const forwardAxis = (root.userData.driveForwardAxis as "-X" | "+X" | "-Z" | "+Z" | undefined) ?? "-X";
    const boundsRotation = root.rotation.y + (forwardAxis === "-Z" || forwardAxis === "+Z" ? Math.PI / 2 : 0);
    if (overlapsAtTarget) {
      this.reportBlocked("overlapping a solid collider", next);
      return false;
    }
    if (!isVehicleWithinWorldBounds(next, boundsRotation, bounds)) {
      this.reportBlocked("edge of the map", next, bounds);
      return false;
    }
    return true;
  }

  /** Says in the console why the car stopped, at most once a second. */
  private reportBlocked(reason: string, at: THREE.Vector3, detail?: unknown) {
    if (!import.meta.env.DEV || performance.now() - this.lastBlockedLogAt < 1000) return;
    this.lastBlockedLogAt = performance.now();
    console.warn(`[vehicle] Car blocked: ${reason}.`, { at: at.toArray(), detail });
  }

  private playDoor(open: boolean) {
    const animationSet = this.current
      ? this.animationsByVehicle.get(this.current)
      : undefined;
    const action = animationSet
      ? findDoorAction(animationSet.actions, open)
      : undefined;

    // Door animation is optional. The player can still enter, drive, and exit
    // when a vehicle has no door clip; do not make that a vehicle error.
    if (!action) {
      const key = `${this.current?.id ?? "unknown"}:${open ? "open" : "close"}`;
      if (!this.missingDoorWarnings.has(key)) {
        this.missingDoorWarnings.add(key);
        console.warn(
          `[vehicle] No matching ${open ? "door-open" : "door-close"} clip for ${this.current?.id ?? "vehicle"}. ` +
          `Available exported clips: ${animationSet?.actions.size ? [...animationSet.actions.keys()].join(", ") : "(none)"}. ` +
          "The vehicle remains drivable; export the Blender actions as glTF animations to enable the door movement.",
        );
      }
      return;
    }

    action.enabled = true;
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().setEffectiveWeight(1).play();
    if (this.activeDoorAction) {
      action.crossFadeFrom(this.activeDoorAction, 0.12, false);
    }
    this.activeDoorAction = action;
  }

  private updateWheels(speed: number, turnInput: number) {
    const next = new Set<string>();
    const actions = this.current
      ? this.animationsByVehicle.get(this.current)?.actions
      : undefined;

    if (actions && Math.abs(speed) > 0.08) {
      const motion: "gas" | "reverse" = speed < 0 ? "reverse" : "gas";
      for (const wheel of ["FL", "FR", "RL", "RR"]) {
        const isFront = wheel === "FL" || wheel === "FR";
        const requestedMotion = isFront && turnInput !== 0
          ? (turnInput > 0 ? "left" : "right")
          : motion;
        const name = findWheelActionName(actions, wheel, requestedMotion);
        if (name) next.add(name);
      }
    }

    this.activeWheelActions.forEach((name) => {
      if (!next.has(name)) actions?.get(name)?.stop();
    });
    next.forEach((name) => {
      if (this.activeWheelActions.has(name)) return;
      const action = actions?.get(name);
      action?.setLoop(THREE.LoopRepeat, Infinity);
      action?.reset().play();
    });
    this.activeWheelActions = next;
  }
}