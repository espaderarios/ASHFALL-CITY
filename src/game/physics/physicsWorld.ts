import * as THREE from "three";
import type {
  Collider,
  ColliderDesc,
  RigidBody,
} from "@dimforge/rapier3d-compat";
import {
  collisionGroupsFor,
  CollisionLayer,
} from "./collisionLayers";
import {
  TriggerSystem,
  type TriggerCallbacks,
} from "./triggerSystem";
import type { WorldBounds } from "./collision";

type RapierModule = typeof import("@dimforge/rapier3d-compat");

const FIXED_TIME_STEP = 1 / 60;
const MAX_CATCH_UP_STEPS = 4;

let rapierModulePromise: Promise<RapierModule> | null = null;

async function loadRapier() {
  if (!rapierModulePromise) {
    const initialization = import("@dimforge/rapier3d-compat").then(
      async (api) => {
        await api.init();
        return api;
      },
    );
    rapierModulePromise = initialization.catch((error: unknown) => {
      rapierModulePromise = null;
      throw error;
    });
  }
  return rapierModulePromise;
}

interface StaticSector {
  body: RigidBody;
}

export interface ColliderMaterialOptions {
  friction?: number;
  restitution?: number;
}

export interface DynamicBodyOptions {
  linearDamping?: number;
  angularDamping?: number;
}

export interface DynamicBoxOptions extends DynamicBodyOptions, ColliderMaterialOptions {
  density?: number;
  layer?: CollisionLayer;
  ownerId?: string;
}

export interface DynamicBoxResult {
  body: RigidBody;
  collider: Collider;
}

function finiteOr(value: number | undefined, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function nonNegative(value: number | undefined, fallback: number) {
  return Math.max(0, finiteOr(value, fallback));
}

function assertFiniteVector(value: THREE.Vector3, label: string) {
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y) || !Number.isFinite(value.z)) {
    throw new Error(`${label} must contain finite x, y, and z values.`);
  }
}

function assertPositiveHalfExtents(value: THREE.Vector3) {
  assertFiniteVector(value, "Static collider half-extents");
  if (value.x <= 0 || value.y <= 0 || value.z <= 0) {
    throw new Error("Static collider half-extents must all be greater than zero.");
  }
}

function assertValidTrimesh(vertices: Float32Array, indices: Uint32Array) {
  if (vertices.length < 9 || vertices.length % 3 !== 0) {
    throw new Error("Triangle-mesh vertices must contain at least three XYZ vertices.");
  }
  if (indices.length < 3 || indices.length % 3 !== 0) {
    throw new Error("Triangle-mesh indices must contain complete triangles.");
  }

  const vertexCount = vertices.length / 3;
  for (let i = 0; i < vertices.length; i += 1) {
    if (!Number.isFinite(vertices[i])) {
      throw new Error(`Triangle-mesh vertex ${Math.floor(i / 3)} contains a non-finite coordinate.`);
    }
  }
  for (let i = 0; i < indices.length; i += 1) {
    if (indices[i] >= vertexCount) {
      throw new Error(`Triangle-mesh index ${indices[i]} is outside the vertex buffer.`);
    }
  }
}

export class PhysicsWorld {
  readonly api: RapierModule;
  readonly world: InstanceType<RapierModule["World"]>;
  readonly triggers = new TriggerSystem();

  private readonly eventQueue: InstanceType<RapierModule["EventQueue"]>;
  private readonly sectors = new Map<string, StaticSector>();
  private accumulator = 0;
  private disposed = false;
  private generatedBodyId = 0;

  private constructor(
    api: RapierModule,
    worldBounds: WorldBounds,
  ) {
    this.api = api;
    // Rigid bodies use metre-like world units and standard gravity. The
    // kinematic player controller has its own tuned gravity for responsive
    // platform movement.
    this.world = new api.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_TIME_STEP;
    this.eventQueue = new api.EventQueue(true);
    this.createSector("ashfall-city");
    this.addWorldBounds("ashfall-city", worldBounds);
  }

  static async create(worldBounds: WorldBounds) {
    const api = await loadRapier();
    return new PhysicsWorld(api, worldBounds);
  }

  static async prepare() {
    await loadRapier();
  }

  createSector(id: string) {
    this.assertActive();
    if (this.sectors.has(id)) {
      throw new Error(`Physics sector "${id}" already exists.`);
    }

    const body = this.world.createRigidBody(this.api.RigidBodyDesc.fixed());
    this.sectors.set(id, { body });
    return body;
  }

  hasSector(id: string) {
    return this.sectors.has(id);
  }

  addStaticBox(
    sectorId: string,
    center: THREE.Vector3,
    halfExtents: THREE.Vector3,
    layer = CollisionLayer.StaticEnvironment,
    material: ColliderMaterialOptions = {},
  ) {
    assertFiniteVector(center, "Static collider center");
    assertPositiveHalfExtents(halfExtents);
    const sector = this.getSector(sectorId);
    const descriptor = this.api.ColliderDesc.cuboid(
      halfExtents.x,
      halfExtents.y,
      halfExtents.z,
    )
      .setTranslation(center.x, center.y, center.z)
      .setFriction(material.friction ?? 0.8)
      .setRestitution(material.restitution ?? 0)
      .setCollisionGroups(collisionGroupsFor(layer));
    return this.world.createCollider(descriptor, sector.body);
  }

  addStaticTrimesh(
    sectorId: string,
    vertices: Float32Array,
    indices: Uint32Array,
    layer = CollisionLayer.StaticEnvironment,
    material: ColliderMaterialOptions = {},
  ) {
    assertValidTrimesh(vertices, indices);
    const sector = this.getSector(sectorId);
    const descriptor = this.api.ColliderDesc.trimesh(vertices, indices)
      .setFriction(material.friction ?? 0.8)
      .setRestitution(material.restitution ?? 0)
      .setCollisionGroups(collisionGroupsFor(layer));
    return this.world.createCollider(descriptor, sector.body);
  }

  addSectorTriggerBox(
    sectorId: string,
    center: THREE.Vector3,
    halfExtents: THREE.Vector3,
    id: string,
    callbacks: TriggerCallbacks,
    acceptedLayers: CollisionLayer[] = [CollisionLayer.Player],
  ) {
    const sector = this.getSector(sectorId);
    const descriptor = this.api.ColliderDesc.cuboid(
      halfExtents.x,
      halfExtents.y,
      halfExtents.z,
    ).setTranslation(center.x, center.y, center.z);
    return this.addTriggerCollider(
      sector.body,
      descriptor,
      id,
      acceptedLayers,
      callbacks,
      sectorId,
    );
  }

  createFixedBody(position: THREE.Vector3) {
    this.assertActive();
    return this.world.createRigidBody(
      this.api.RigidBodyDesc.fixed().setTranslation(
        position.x,
        position.y,
        position.z,
      ),
    );
  }

  createKinematicBody(position: THREE.Vector3) {
    this.assertActive();
    return this.world.createRigidBody(
      this.api.RigidBodyDesc.kinematicPositionBased().setTranslation(
        position.x,
        position.y,
        position.z,
      ),
    );
  }

  /** Creates a force-driven body for movable world objects. */
  createDynamicBody(
    position: THREE.Vector3,
    options: DynamicBodyOptions = {},
  ) {
    this.assertActive();
    assertFiniteVector(position, "Dynamic body position");
    return this.world.createRigidBody(
      this.api.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setLinearDamping(nonNegative(options.linearDamping, 0.08))
        .setAngularDamping(nonNegative(options.angularDamping, 0.18)),
    );
  }

  /**
   * Creates a dynamic box with trigger registration. Use this for crates,
   * loose objects, breakable-prop pieces, and other pushable world objects.
   */
  createDynamicBox(
    position: THREE.Vector3,
    halfExtents: THREE.Vector3,
    id = `physics-prop-${++this.generatedBodyId}`,
    options: DynamicBoxOptions = {},
  ): DynamicBoxResult {
    assertFiniteVector(halfExtents, "Dynamic box half-extents");
    if (halfExtents.x <= 0 || halfExtents.y <= 0 || halfExtents.z <= 0) {
      throw new Error("Dynamic box half-extents must all be greater than zero.");
    }
    const body = this.createDynamicBody(position, options);
    const descriptor = this.api.ColliderDesc.cuboid(
      halfExtents.x,
      halfExtents.y,
      halfExtents.z,
    )
      .setDensity(nonNegative(options.density, 1))
      .setFriction(nonNegative(options.friction, 0.75))
      .setRestitution(THREE.MathUtils.clamp(
        finiteOr(options.restitution, 0.08),
        0,
        1,
      ));
    const collider = this.addActorCollider(
      body,
      descriptor,
      id,
      options.layer ?? CollisionLayer.Debris,
      options.ownerId,
    );
    return { body, collider };
  }

  removeDynamicBox(box: DynamicBoxResult) {
    this.assertActive();
    this.triggers.unregisterActor(box.collider.handle);
    this.world.removeRigidBody(box.body);
  }

  addActorCollider(
    body: RigidBody,
    descriptor: ColliderDesc,
    id: string,
    layer: CollisionLayer,
    ownerId?: string,
  ) {
    this.assertActive();
    const collider = this.world.createCollider(
      descriptor.setCollisionGroups(collisionGroupsFor(layer)),
      body,
    );
    this.triggers.registerActor(collider.handle, id, layer, ownerId);
    return collider;
  }

  addTriggerCollider(
    body: RigidBody,
    descriptor: ColliderDesc,
    id: string,
    acceptedLayers: CollisionLayer[],
    callbacks: TriggerCallbacks,
    ownerId?: string,
  ) {
    this.assertActive();
    const collider = this.world.createCollider(
      descriptor
        .setSensor(true)
        .setCollisionGroups(collisionGroupsFor(CollisionLayer.Trigger))
        .setActiveEvents(this.api.ActiveEvents.COLLISION_EVENTS)
        .setActiveCollisionTypes(
          this.api.ActiveCollisionTypes.DEFAULT |
            this.api.ActiveCollisionTypes.KINEMATIC_FIXED |
            this.api.ActiveCollisionTypes.KINEMATIC_KINEMATIC,
        ),
      body,
    );
    this.triggers.registerTrigger(
      collider.handle,
      id,
      acceptedLayers,
      callbacks,
      ownerId,
    );
    return collider;
  }

  addWorldBounds(
    sectorId: string,
    bounds: WorldBounds,
    floorY = 0,
  ) {
    const thickness = 0.12;
    const halfHeight = 32;
    const centerY = floorY + halfHeight - 2;
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerZ = (bounds.minZ + bounds.maxZ) / 2;
    const halfWidth = Math.max((bounds.maxX - bounds.minX) / 2, 0.5);
    const halfDepth = Math.max((bounds.maxZ - bounds.minZ) / 2, 0.5);

    this.addStaticBox(
      sectorId,
      new THREE.Vector3(bounds.minX, centerY, centerZ),
      new THREE.Vector3(thickness, halfHeight, halfDepth + thickness),
    );
    this.addStaticBox(
      sectorId,
      new THREE.Vector3(bounds.maxX, centerY, centerZ),
      new THREE.Vector3(thickness, halfHeight, halfDepth + thickness),
    );
    this.addStaticBox(
      sectorId,
      new THREE.Vector3(centerX, centerY, bounds.minZ),
      new THREE.Vector3(halfWidth + thickness, halfHeight, thickness),
    );
    this.addStaticBox(
      sectorId,
      new THREE.Vector3(centerX, centerY, bounds.maxZ),
      new THREE.Vector3(halfWidth + thickness, halfHeight, thickness),
    );
  }

  stepFrame(
    frameDelta: number,
    beforeStep: (fixedDelta: number) => void,
    afterStep: (fixedDelta: number) => void,
  ) {
    this.assertActive();
    this.accumulator += Math.min(Math.max(frameDelta, 0), FIXED_TIME_STEP * MAX_CATCH_UP_STEPS);
    this.accumulator = Math.min(
      this.accumulator,
      FIXED_TIME_STEP * MAX_CATCH_UP_STEPS,
    );

    let stepCount = 0;
    while (
      this.accumulator >= FIXED_TIME_STEP &&
      stepCount < MAX_CATCH_UP_STEPS
    ) {
      beforeStep(FIXED_TIME_STEP);
      this.world.step(this.eventQueue);
      this.eventQueue.drainCollisionEvents((handleA, handleB, started) => {
        this.triggers.handleCollisionEvent(handleA, handleB, started);
      });
      this.triggers.dispatchStay();
      afterStep(FIXED_TIME_STEP);
      this.accumulator -= FIXED_TIME_STEP;
      stepCount += 1;
    }

    return this.accumulator / FIXED_TIME_STEP;
  }

  debugRender() {
    this.assertActive();
    return this.world.debugRender();
  }

  unloadSector(id: string) {
    this.assertActive();
    const sector = this.sectors.get(id);
    if (!sector) return false;
    // Remove trigger registrations before Rapier destroys the sector body so
    // stale handles cannot survive a streamed district unload.
    this.triggers.unregisterOwner(id);
    this.world.removeRigidBody(sector.body);
    this.sectors.delete(id);
    return true;
  }

  dispose() {
    if (this.disposed) return;
    this.triggers.clear();
    this.eventQueue.free();
    this.world.free();
    this.sectors.clear();
    this.disposed = true;
  }

  private getSector(id: string) {
    this.assertActive();
    const sector = this.sectors.get(id);
    if (!sector) throw new Error(`Physics sector "${id}" is not registered.`);
    return sector;
  }

  private assertActive() {
    if (this.disposed) {
      throw new Error("Cannot use a disposed physics world.");
    }
  }
}
