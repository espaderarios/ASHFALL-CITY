import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Collider } from "@dimforge/rapier3d-compat";
import { mapState } from "../ui/map/mapState";
import {
  BUS_STOP_ASSET,
  RUINED_CITY_ASSET,
  SWIM_FAST_SPEED,
  SWIM_SPEED,
  WADE_SPEED_SCALE,
  WADE_START_DEPTH,
  WORLD_STREAM_LOAD_DISTANCE,
  WORLD_STREAM_UNLOAD_DISTANCE,
  WORLD_STREAM_UPDATE_INTERVAL,
} from "./config";
import { assetUrl } from "./core/assetUrl";
import { disposeObject } from "./core/disposeObject";
import { createLoadingProgress } from "./core/loadingProgress";
import { createCharacter } from "./entities/characters";
import type { GameCallbacks } from "./gameCallbacks";
import { GamePhysics } from "./physics/gamePhysics";
import { ShowroomVehicleColliders } from "./physics/showroomVehicleColliders";
import { PLAYER_RUN_SPEED, PLAYER_SPEED, PLAYER_TURN_SPEED } from "./player/animations";
import { CharacterAnimator } from "./player/characterAnimator";
import { loadPlayerCharacter } from "./player/loadPlayerCharacter";
import { LocomotionAnimation } from "./player/locomotionAnimation";
import { createPlayerInput } from "./player/playerInput";
import { PlayerMotion } from "./player/playerMotion";
import { PlayerRig } from "./player/playerRig";
import { SwimSystem } from "./player/swimming";
import { createStage } from "./rendering/createStage";
import { PerformanceMonitor } from "./rendering/PerformanceMonitor";
import { CameraController } from "./systems/camera/CameraController";
import { ContactNpc } from "./systems/contact/contactNpc";
import { NpcInteractionSystem } from "./systems/npc/NpcInteractionSystem";
import type { NearbyNpcTarget } from "./systems/npc/npcTypes";
import { CharacterStateMachine } from "./systems/vehicles/characterState";
import { VehicleSystem } from "./systems/vehicles/vehicleSystem";
import { isEnvironmentWalkableSurface } from "./world/environmentObjectRole";
import { LiquidRegistry } from "./world/liquids";
import {
  createWorldState,
  isWorldLoaded,
  type LoadContext,
  type SpawnPoint,
} from "./world/loaders/loadContext";
import { loadWorld } from "./world/loaders/loadWorld";
import { unionWorldBounds, toWorldBounds } from "./world/meshUtils";
import { WorldMeshStreamer } from "./world/WorldMeshStreamer";
import { ProximityAssetStreamer } from "./world/ProximityAssetStreamer";
import { debugLog } from "./core/debugLog";
import { carDealerNpc } from "../data/npcs/carDealer";

/**
 * Builds the running game on a canvas and returns a function that tears it
 * down. `callbacks` is a ref so the UI can swap handlers without a restart.
 */
export function createGame(
  canvas: HTMLCanvasElement,
  callbacks: { readonly current: GameCallbacks },
): () => void {
  let disposed = false;
  let sceneReady = false;
  const isDisposed = () => disposed;
  const fail = (message: string) => callbacks.current.onSceneError(message);

  // --- Scene ---------------------------------------------------------------
  const stage = createStage(canvas);
  const performanceMonitor = import.meta.env.DEV
    ? new PerformanceMonitor(canvas.parentElement ?? document.body)
    : null;
  const { scene, camera } = stage;
  const cameraController = new CameraController(camera, canvas);
  const environmentRoot = new THREE.Group();
  environmentRoot.name = "Ashfall_World";
  scene.add(environmentRoot);

  // --- World state ---------------------------------------------------------
  const world = createWorldState();
  const liquids = new LiquidRegistry();
  const streamer = new WorldMeshStreamer({
    loadDistance: WORLD_STREAM_LOAD_DISTANCE,
    unloadDistance: WORLD_STREAM_UNLOAD_DISTANCE,
    updateInterval: WORLD_STREAM_UPDATE_INTERVAL,
  });
  const proximityAssetStreamer = new ProximityAssetStreamer();
  const spawn = {
    position: new THREE.Vector3(-375, -19.98, 75),
    rotation: new THREE.Quaternion(),
  };

  // --- Player --------------------------------------------------------------
  const rig = new PlayerRig();
  const player = rig.object;
  player.position.set(0, 0, 24);
  scene.add(player);
  const placeholder = createCharacter("#c0c2ca", "#454b4a");
  player.add(placeholder);
  const animator = new CharacterAnimator();
  const motion = new PlayerMotion(player);
  const state = new CharacterStateMachine((mode) =>
    callbacks.current.onVehicleStateChange(mode),
  );
  const locomotion = new LocomotionAnimation(animator, state);
  const swimming = new SwimSystem(liquids, stage.setUnderwater, (status) =>
    callbacks.current.onSwimStatusChange(status),
  );
  let characterLoaded = false;

  // --- Contact, vehicles and physics ---------------------------------------
  const contact = new ContactNpc(scene);
  let nearContact = false;
  let nearbyNpcId: string | null = null;
  let animatedDialogueNpcId: string | null = null;
  let npcInteractionUpdateAccumulator = 0;
  let nearbyNpcTarget: NearbyNpcTarget | null = null;
  const NPC_INTERACTION_UPDATE_INTERVAL = 0.1;
  const npcInteractions = new NpcInteractionSystem(() => world.npcInteractionPoints);

  const showroomVehicles = new ShowroomVehicleColliders();
  const showroomVehicleAssets = new Map<string, { root: THREE.Object3D; animations: THREE.AnimationClip[] }>();
  const activatedOwnedVehicleIds = new Set<string>();
  const attemptedOwnedVehicleIds = new Set<string>();
  let handledGuideVehicleId: string | null = null;
  const physics = new GamePhysics({
    world,
    scene,
    environmentRoot,
    showroomVehicles,
    isDisposed,
    fail,
    onEnvironmentReady: () => registerActors(),
  });

  const input = createPlayerInput({
    isReady: () => sceneReady,
    isOnFoot: () => state.onFoot,
    isDriving: () => state.current === "driving",
    isSwimming: () => swimming.isSwimming,
    cycleCameraView: () => {
      const wasFirstPerson = cameraController.isFirstPerson();
      cameraController.cycleView();
      if (wasFirstPerson) rig.resetCameraYaw();
    },
    adjustCameraSensitivity: (direction) => cameraController.adjustSensitivity(direction),
    dismiss: () => callbacks.current.onLeaveContact(),
    interact: () => {
      if (state.current === "driving") {
        vehicles.requestExit();
      } else if (state.onFoot) {
        // Do not let E trigger world interactions behind an open dialogue.
        if (callbacks.current.activeDialogueNpcId) return;
        // At a purchased car's driver door, entering the car takes priority
        // over a nearby NPC's wider conversation radius.
        if (!vehicles.tryEnter()) {
          if (nearbyNpcId) callbacks.current.onNpcInteract(nearbyNpcId);
          else if (nearContact) callbacks.current.onContact();
        }
      }
    },
    togglePhysicsDebug: () => physics.toggleDebug(),
  });

  const vehicles = new VehicleSystem({
    scene,
    rig,
    animator,
    motion,
    state,
    clearMovementKeys: () => input.clearMovement(),
    notify: (message) => callbacks.current.onVehicleNotice(message),
    getWalkableSurfaces: () => world.walkableSurfaces,
    getWorldBounds: () => world.bounds,
    getPhysics: () => physics.world,
  });

  /** Remove the static display collider before registering the drivable car. */
  const activateOwnedShowroomVehicle = (
    root: THREE.Object3D,
    id: string,
    animations: THREE.AnimationClip[] = [],
  ) => {
    showroomVehicles.remove(root);
    const activated = vehicles.registerPurchasedVehicle(root, id, animations);
    if (activated) {
      activatedOwnedVehicleIds.add(id);
      return true;
    }

    // Registration failed: restore the solid showroom display collider.
    showroomVehicles.add(root, id);
    console.error(`[vehicle] Could not activate owned showroom car "${id}".`);
    return false;
  };

  // --- Startup -------------------------------------------------------------
  /** Adds the player, contact and vehicles once their assets and physics exist. */
  const registerActors = () => {
    const physicsWorld = physics.world;
    if (!physicsWorld || !physics.environmentReady) return;

    if (characterLoaded && !motion.controller) {
      if (!world.bounds) throw new Error("Playable world bounds are unavailable.");
      motion.create(physicsWorld, world.bounds);
    }

    contact.registerPhysics(physicsWorld, {
      onEnterRange: (actorId) => {
        if (disposed) return;
        if (import.meta.env.DEV) {
          debugLog(`[trigger] ${actorId} entered contact-interaction.`);
        }
        if (!state.onFoot) return;
        nearContact = true;
        callbacks.current.onNearbyContact(true);
      },
      onLeaveRange: (actorId) => {
        if (disposed) return;
        if (import.meta.env.DEV) {
          debugLog(`[trigger] ${actorId} exited contact-interaction.`);
        }
        nearContact = false;
        callbacks.current.onNearbyContact(false);
        callbacks.current.onLeaveContact();
      },
    });
    vehicles.registerPhysics(physicsWorld);
    publishWhenReady();
  };

  const publishWhenReady = () => {
    if (
      sceneReady ||
      disposed ||
      !characterLoaded ||
      !isWorldLoaded(world) ||
      !motion.controller ||
      !contact.hasPhysics ||
      !vehicles.allBodiesRegistered
    ) {
      return;
    }

    sceneReady = true;
    player.position.copy(spawn.position);
    player.quaternion.copy(spawn.rotation);
    rig.syncYawFromObject();
    player.visible = true;
    motion.placeAtObject();
    cameraController.setViewMode("third-person");
    cameraController.setControlsEnabled(true);
    cameraController.snapPositionOnNextUpdate();
    if (world.bounds) stage.captureMap(world.bounds, player);
    performanceMonitor?.markSceneReady();
    progress.report(100, "Ashfall City is ready");
    callbacks.current.onSceneReady();
  };

  // --- Asset loading -------------------------------------------------------
  const progress = createLoadingProgress(
    [
      "/assets/environment/AshfallCity.glb",
      "/assets/characters/Dmitri.glb",
      RUINED_CITY_ASSET,
      BUS_STOP_ASSET,
    ],
    (value, label) => callbacks.current.onLoadingProgress(value, label),
  );
  const loadingManager = new THREE.LoadingManager();
  loadingManager.setURLModifier(assetUrl); // every GLB load goes through R2
  loadingManager.onStart = () => progress.report(25, "Loading Ashfall City");
  const gltfLoader = new GLTFLoader(loadingManager);

  const loadContext: LoadContext = {
    world,
    gltfLoader,
    environmentRoot,
    liquids,
    isDisposed,
    fail,
    reportAssetProgress: progress.reportAsset,
    registerProximityAsset: (ownerId, position, loadRadius, unloadRadius, label, load, canUnload) => {
      proximityAssetStreamer.register({
        id: ownerId,
        position,
        loadDistance: loadRadius,
        unloadDistance: unloadRadius,
        label,
        load,
        canUnload,
      });
    },
    canUnloadProximityAsset: (ownerId) =>
      ownerId !== "car-dealership" ||
      (callbacks.current.activeDialogueNpcId !== carDealerNpc.id &&
        animatedDialogueNpcId !== carDealerNpc.id),
    unregisterStreamedMeshes: (root) => streamer.unregister(root),
    unregisterShowroomVehicles: (ownerId) => {
      const prefix = `${ownerId}:`;
      for (const [vehicleId, asset] of showroomVehicleAssets) {
        if (!vehicleId.startsWith(prefix)) continue;
        showroomVehicles.remove(asset.root);
        showroomVehicleAssets.delete(vehicleId);
      }
    },
    unregisterNpc: (id) => {
      const npcAnimator = world.npcAnimatorsById.get(id);
      npcAnimator?.dispose();
      world.npcAnimatorsById.delete(id);
      world.npcAnimators = world.npcAnimators.filter((entry) => entry !== npcAnimator);
      world.npcInteractionPoints = world.npcInteractionPoints.filter((entry) => entry.id !== id);

      const npcRoot = environmentRoot.getObjectByName(`NPC_${id}`);
      if (npcRoot) {
        streamer.unregister(npcRoot);
        npcRoot.parent?.remove(npcRoot);
        disposeObject(npcRoot);
      }

      if (nearbyNpcId === id) {
        nearbyNpcId = null;
        nearbyNpcTarget = null;
        callbacks.current.onNearbyNpc(null);
      }
      if (animatedDialogueNpcId === id) animatedDialogueNpcId = null;
    },
    streamMeshes: (root, label, protectedMeshes = new Set()) => {
      const added = streamer.register(
        root,
        (mesh) =>
          mesh.visible &&
          !protectedMeshes.has(mesh) &&
          !isEnvironmentWalkableSurface(mesh),
      );
      if (import.meta.env.DEV && added > 0) {
        debugLog(
          `[streaming] Registered ${added} ${label} mesh(es) for distance-based progressive visibility.`,
        );
      }
    },
    registerAdditionalEnvironment: (root, hasAuthoredColliders, ownerId) =>
      physics.registerAdditionalEnvironment(root, hasAuthoredColliders, ownerId),
    unregisterAdditionalEnvironment: (ownerId) =>
      physics.unregisterAdditionalEnvironment(ownerId),
    includeBounds: (box) => {
      if (box.isEmpty()) return;
      world.bounds = unionWorldBounds(world.bounds, toWorldBounds(box));
    },
    refreshCameraCollisionMeshes: () =>
      cameraController.setCollisionMeshes([...world.cameraCollisionMeshes]),
    addShowroomVehicle: (root, id, animations = []) => {
      // The dealership can reload after you drive off. Don't show a second copy.
      if (activatedOwnedVehicleIds.has(id)) {
        root.visible = false;
        return;
      }
      showroomVehicles.add(root, id);
      showroomVehicleAssets.set(id, { root, animations });
      // Purchases can happen before a streamed GLB finishes loading.
      if (callbacks.current.getOwnedVehicleIds().includes(id) && !attemptedOwnedVehicleIds.has(id)) {
        attemptedOwnedVehicleIds.add(id);
        activateOwnedShowroomVehicle(root, id, animations);
      }
    },
    setSpawnPoint: (point: SpawnPoint) => {
      spawn.position.copy(point.position);
      spawn.rotation.copy(point.rotation);
      contact.placeNear(point);
      player.position.copy(point.position);
      player.quaternion.copy(point.rotation);
      rig.syncYawFromObject();
    },
    advanceStartup: () => {
      physics.initializeWhenLoaded();
      physics.buildEnvironment();
      publishWhenReady();
    },
  };

  loadWorld(loadContext);
  loadPlayerCharacter({
    gltfLoader,
    rig,
    animator,
    isDisposed,
    fail,
    reportAssetProgress: progress.reportAsset,
    onAnimationFinished: (action) => {
      if (animator.is(action, "Jumping")) {
        if (motion.controller?.isGrounded) animator.play("Idle", true);
      } else {
        vehicles.onAnimationFinished(action);
      }
    },
    onLoaded: () => {
      player.remove(placeholder);
      disposeObject(placeholder);
      characterLoaded = true;
      progress.reportAsset("/assets/characters/Dmitri.glb", 1);
      registerActors();
      publishWhenReady();
    },
  });

  // --- Frame loop ----------------------------------------------------------
  const direction = new THREE.Vector3();
  // While seated, player.position is relative to the car seat, so anything that
  // needs to know where the player is in the world must use this instead.
  const playerWorldPosition = new THREE.Vector3();
  const vehicleForward = new THREE.Vector3();
  const clock = new THREE.Clock();
  let frameId = 0;

  const fixedStep = (fixedDelta: number) => {
    let speed = 0;
    let ignoredCollider: Collider | null = null;
    direction.set(0, 0, 0);
    vehicles.pushTransformsToBodies();

    if (state.current === "approachingVehicle") {
      if (vehicles.advanceApproach(fixedDelta, direction)) {
        speed = PLAYER_SPEED;
        ignoredCollider = vehicles.currentCollider;
      }
    } else if (state.onFoot && input.moveAxis !== 0) {
      // W/S propel along the facing direction, including during a dive.
      const yaw = rig.facingYaw;
      direction
        .set(-Math.sin(yaw), 0, -Math.cos(yaw))
        .multiplyScalar(input.moveAxis);
      if (swimming.isSwimming) {
        speed = input.runHeld ? SWIM_FAST_SPEED : SWIM_SPEED;
      } else {
        speed =
          (input.runHeld ? PLAYER_RUN_SPEED : PLAYER_SPEED) *
          (swimming.waterDepth > WADE_START_DEPTH ? WADE_SPEED_SCALE : 1);
      }
    }

    const { jumped } = motion.step(
      direction,
      speed,
      rig.yaw,
      input.consumeJump(),
      fixedDelta,
      ignoredCollider,
    );
    if (jumped) animator.play("Jumping", false);
  };

  const afterFixedStep = () => {
    motion.afterWorldStep();
    if (state.onFoot || state.current === "approachingVehicle") rig.applyYaw();
    vehicles.pullTransformsFromBodies();
  };

  const updateCamera = (delta: number) => {
    const vehicle = vehicles.followRoot;
    const firstPerson = cameraController.isFirstPerson();
    const forwardAxis = vehicle
      ? (vehicle.userData.driveForwardAxis as "-X" | "+X" | "-Z" | "+Z" | undefined) ?? "-X"
      : "-X";
    const vehicleCameraOffset = forwardAxis === "-X"
      ? Math.PI / 2
      : forwardAxis === "+X"
        ? -Math.PI / 2
        : forwardAxis === "-Z"
          ? 0
          : Math.PI;
    const followRotation = vehicle
      ? vehicle.rotation.y + vehicleCameraOffset
      : firstPerson
        ? rig.facingYaw
        : rig.cameraYaw;
    if (rig.visual) rig.visual.visible = !firstPerson;
    cameraController.update(
      vehicle?.position ?? player.position,
      followRotation,
      delta,
      vehicle !== undefined,
      rig.headBone ?? undefined,
    );
  };

  const animate = () => {
    const frameWorkStart = performanceMonitor ? performance.now() : 0;
    frameId = window.requestAnimationFrame(animate);
    const frameSeconds = clock.getDelta();
    const delta = Math.min(frameSeconds, 0.05);
    const { moveAxis, turnAxis } = input;

    motion.snapObjectToBody();
    if (state.onFoot && turnAxis === 0 && moveAxis !== 0 && !cameraController.isFirstPerson()) {
      rig.resetCameraYaw();
    }
    if (state.onFoot && turnAxis !== 0) {
      rig.yaw += turnAxis * PLAYER_TURN_SPEED * delta;
      rig.applyYaw();
    }

    // Register only cars that belong to this player. Unpurchased showroom cars
    // stay static and keep their showroom collision.
    for (const vehicleId of callbacks.current.getOwnedVehicleIds()) {
      if (attemptedOwnedVehicleIds.has(vehicleId)) continue;
      const available = showroomVehicleAssets.get(vehicleId);
      if (!available) continue;
      attemptedOwnedVehicleIds.add(vehicleId);
      activateOwnedShowroomVehicle(
        available.root,
        vehicleId,
        available.animations,
      );
    }

    // React requests a guide after a successful dealership transaction.
    const requestedGuideId = callbacks.current.guidedVehicleId;
    if (requestedGuideId && requestedGuideId !== handledGuideVehicleId) {
      if (vehicles.guidePlayerToVehicle(requestedGuideId)) {
        handledGuideVehicleId = requestedGuideId;
      }
    } else if (!requestedGuideId) {
      handledGuideVehicleId = null;
    }

    vehicles.drive(delta, moveAxis, turnAxis);
    swimming.update(delta, motion.controller, {
      onFoot: state.onFoot,
      moving: motion.moved,
      diveHeld: input.diveHeld,
      surfaceHeld: input.surfaceHeld,
    });
    const physicsStart = performanceMonitor ? performance.now() : 0;
    const physicsInterpolation =
      physics.world?.stepFrame(delta, fixedStep, afterFixedStep) ?? 1;
    const physicsStepMs = performanceMonitor
      ? performance.now() - physicsStart
      : 0;
    motion.interpolate(physicsInterpolation);

    if (state.onFoot) {
      locomotion.update(delta, {
        isSwimming: swimming.isSwimming,
        moved: motion.moved,
        grounded: motion.controller?.isGrounded,
        runHeld: input.runHeld,
      });
    } else {
      locomotion.reset();
    }
    player.getWorldPosition(playerWorldPosition);
    // The world's water keeps animating wherever the player is.
    world.ruinedCityMixer?.update(delta);
    // NPC animation LOD: nearby characters animate at full rate, while distant
    // characters update less often to reduce CPU work from AnimationMixers.
    for (const npcAnimator of world.npcAnimators) {
      npcAnimator.update(delta, playerWorldPosition);
    }
    vehicles.updateAnimations(delta);
    vehicles.updateGuidance(player.position);
    animator.update(delta);
    vehicles.updateTransition();
    contact.update(performance.now());

    // NPC anchors are registered in world space when their character GLBs load.
    // A 10 Hz interaction scan is responsive for conversation ranges and avoids
    // walking the complete NPC list on every rendered frame.
    npcInteractionUpdateAccumulator += delta;
    if (npcInteractionUpdateAccumulator >= NPC_INTERACTION_UPDATE_INTERVAL) {
      npcInteractionUpdateAccumulator %= NPC_INTERACTION_UPDATE_INTERVAL;
      nearbyNpcTarget = state.onFoot
        ? npcInteractions.findNearby(player.position)
        : null;
      const nextNearbyNpcId = nearbyNpcTarget?.id ?? null;
      if (nextNearbyNpcId !== nearbyNpcId) {
        nearbyNpcId = nextNearbyNpcId;
        callbacks.current.onNearbyNpc(nearbyNpcTarget);
      }
    }

    // Select Talking while the matching dialogue is open; restore Idle on close.
    const nextDialogueNpcId = callbacks.current.activeDialogueNpcId;
    if (nextDialogueNpcId !== animatedDialogueNpcId) {
      if (animatedDialogueNpcId) {
        world.npcAnimatorsById.get(animatedDialogueNpcId)?.play("Idle");
      }
      if (nextDialogueNpcId) {
        world.npcAnimatorsById.get(nextDialogueNpcId)?.play("Talking");
      }
      animatedDialogueNpcId = nextDialogueNpcId;
    }

    physics.updateDebug();
    updateCamera(delta);

    // Static mesh visibility LOD and independent-asset lifecycle are separate:
    // mesh streaming only hides scene objects; asset streaming also unregisters
    // physics/gameplay references and releases GLB resources after leaving.
    if (sceneReady) {
      streamer.update(playerWorldPosition, delta);
      proximityAssetStreamer.update(playerWorldPosition);
    }
    mapState.x = playerWorldPosition.x;
    mapState.z = playerWorldPosition.z;
    const drivenCar = vehicles.followRoot;
    if (drivenCar) {
      // The map arrow follows the car's nose while seated.
      const axis = (drivenCar.userData.driveForwardAxis as string | undefined) ?? "-X";
      const sign = axis.startsWith("-") ? -1 : 1;
      vehicleForward
        .set(axis.endsWith("X") ? sign : 0, 0, axis.endsWith("Z") ? sign : 0)
        .applyQuaternion(drivenCar.quaternion);
      mapState.heading = Math.atan2(-vehicleForward.x, -vehicleForward.z);
    } else {
      mapState.heading = rig.facingYaw;
    }
    stage.render(playerWorldPosition);
    if (sceneReady) {
      stage.trackFrameRate(frameSeconds);
      performanceMonitor?.record(
        frameSeconds,
        performance.now() - frameWorkStart,
        physicsStepMs,
        stage.renderer,
      );
    }
  };

  animate();

  return () => {
    disposed = true;
    mapState.image = null;
    proximityAssetStreamer.dispose();
    world.ruinedCityMixer?.stopAllAction();
    for (const npcAnimator of world.npcAnimators) npcAnimator.dispose();
    world.npcAnimators.length = 0;
    world.npcAnimatorsById.clear();
    world.npcInteractionPoints.length = 0;
    showroomVehicleAssets.clear();
    activatedOwnedVehicleIds.clear();
    attemptedOwnedVehicleIds.clear();
    animator.stop();
    vehicles.dispose();
    window.cancelAnimationFrame(frameId);
    stage.stopResizing();
    performanceMonitor?.dispose();
    streamer.dispose();
    input.dispose();
    cameraController.dispose();
    motion.dispose();
    physics.dispose();
    callbacks.current.onNearbyContact(false);
    callbacks.current.onNearbyNpc(null);
    callbacks.current.onVehicleStateChange("onFoot");
    disposeObject(scene);
    stage.dispose();
  };
}