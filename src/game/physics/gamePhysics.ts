import type * as THREE from "three";
import { isWorldLoaded, type WorldState } from "../world/loaders/loadContext";
import { PhysicsDebugRenderer } from "../rendering/PhysicsDebugRenderer";
import { registerEnvironmentColliders } from "./environmentColliders";
import { PhysicsWorld } from "./physicsWorld";
import { registerRoadColliders } from "./roadColliders";
import { addBaseGround } from "./baseGround";
import type { ShowroomVehicleColliders } from "./showroomVehicleColliders";
import { debugLog } from "../core/debugLog";

interface GamePhysicsOptions {
  world: WorldState;
  scene: THREE.Scene;
  environmentRoot: THREE.Group;
  showroomVehicles: ShowroomVehicleColliders;
  isDisposed: () => boolean;
  fail: (message: string) => void;
  onEnvironmentReady: () => void;
}

/** Creates the Rapier world once the environment is loaded, then fills it. */
export class GamePhysics {
  world: PhysicsWorld | null = null;
  environmentReady = false;

  private initializing = false;
  private debugRenderer: PhysicsDebugRenderer | null = null;
  private readonly additionalSectors = new Map<string, string>();

  constructor(private readonly options: GamePhysicsOptions) {
    void PhysicsWorld.prepare().catch((error: unknown) => {
      if (!options.isDisposed()) {
        console.warn(
          "Rapier preload failed; physics initialization will retry after the world loads.",
          error,
        );
      }
    });
  }

  /**
   * Waits for every environment asset, so the world boundary covers all of
   * them, then creates the physics world.
   */
  initializeWhenLoaded() {
    const { world, isDisposed, fail } = this.options;
    if (this.initializing || !world.bounds || !isWorldLoaded(world)) return;
    this.initializing = true;
    if (import.meta.env.DEV) {
      debugLog("[physics] Initializing shared physics with final playable bounds:", world.bounds);
    }
    void PhysicsWorld.create(world.bounds)
      .then((physics) => {
        if (isDisposed()) {
          physics.dispose();
          return;
        }
        this.world = physics;
        this.buildEnvironment();
      })
      .catch((error: unknown) => {
        console.error("Failed to initialize the Rapier physics world.", error);
        fail("Could not initialize the physics system. Reload the game and try again.");
      });
  }

  buildEnvironment() {
    const { world, scene, environmentRoot, showroomVehicles } = this.options;
    const physics = this.world;
    const ground = world.groundMesh;
    if (!physics || !ground || this.environmentReady || !isWorldLoaded(world)) return;

    const result = registerEnvironmentColliders(
      physics,
      environmentRoot,
      ground,
      world.hasAuthoredColliders,
    );
    const roadColliderCount = registerRoadColliders(physics, environmentRoot, ground);
    if (world.bounds) addBaseGround(physics, scene, world.bounds);
    this.environmentReady = true;
    showroomVehicles.attach(physics);
    debugLog(
      `[physics] Registered ${result.boxColliders} box colliders and ${result.triangleMeshes} triangle meshes; ` +
        `${roadColliderCount} road/sidewalk trimeshes; skipped ${result.skippedMeshes} meshes.`,
    );
    if (import.meta.env.DEV) {
      this.debugRenderer = new PhysicsDebugRenderer();
      scene.add(this.debugRenderer.object);
    }
    this.options.onEnvironmentReady();
  }

  /**
   * Adds collision shapes for an optional building loaded after the initial
   * environment build. The main ground and world bounds are not duplicated.
   */
  registerAdditionalEnvironment(
    root: THREE.Object3D,
    hasAuthoredColliders: boolean,
    ownerId?: string,
  ) {
    if (!this.world || !this.environmentReady || this.options.isDisposed()) return;

    const stableOwnerId = ownerId?.trim() || root.uuid;
    const sectorId = `streamed-building:${stableOwnerId}`;
    if (this.additionalSectors.has(stableOwnerId) || this.world.hasSector(sectorId)) {
      debugLog(`[physics] Skipped duplicate streamed collider sector "${sectorId}".`);
      return;
    }

    this.world.createSector(sectorId);
    this.additionalSectors.set(stableOwnerId, sectorId);
    try {
      const result = registerEnvironmentColliders(
        this.world,
        root,
        null,
        hasAuthoredColliders,
        sectorId,
      );
      debugLog(
        `[physics] Added streamed environment "${stableOwnerId}": ${result.boxColliders} box colliders, ` +
          `${result.triangleMeshes} triangle meshes, ${result.skippedMeshes} skipped meshes.`,
      );
    } catch (error) {
      this.world.unloadSector(sectorId);
      this.additionalSectors.delete(stableOwnerId);
      throw error;
    }
  }

  /** Removes a streamed building's Rapier sector before its GLB is disposed. */
  unregisterAdditionalEnvironment(ownerId: string) {
    const sectorId = this.additionalSectors.get(ownerId);
    if (!sectorId || !this.world || this.options.isDisposed()) return false;

    const removed = this.world.unloadSector(sectorId);
    this.additionalSectors.delete(ownerId);
    if (removed) debugLog(`[physics] Unloaded streamed collider sector "${sectorId}".`);
    return removed;
  }

  toggleDebug() {
    this.debugRenderer?.setVisible(!this.debugRenderer.object.visible);
  }

  updateDebug() {
    if (this.world && this.debugRenderer?.object.visible) {
      this.debugRenderer.update(this.world);
    }
  }

  dispose() {
    this.world?.dispose();
    this.additionalSectors.clear();
    if (this.debugRenderer) {
      this.options.scene.remove(this.debugRenderer.object);
      this.debugRenderer.dispose();
    }
  }
}
