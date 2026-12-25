import type * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { WalkableSurface, WorldBounds } from "../../physics/collision";
import type { LiquidRegistry } from "../liquids";
import type { NpcAnimator } from "../../systems/npc/NpcAnimator";
import type { NpcInteractionPoint } from "../../systems/npc/npcTypes";

/** What the asset loaders have built so far. Physics and gameplay read it. */
export interface WorldState {
  /** AshfallCity's base ground. */
  groundMesh: THREE.Mesh | null;
  hasAuthoredColliders: boolean;
  /** Combined playable area of every loaded environment asset. */
  bounds: WorldBounds | null;
  walkableSurfaces: WalkableSurface[];
  cameraCollisionMeshes: THREE.Mesh[];
  /** RuinedCity's own clips (animated water), independent of the player. */
  ruinedCityMixer: THREE.AnimationMixer | null;
  /** Independently animated NPCs loaded from character GLBs. */
  npcAnimators: NpcAnimator[];
  /** NPC animation controllers indexed by their stable NPC IDs. */
  npcAnimatorsById: Map<string, NpcAnimator>;
  /** World-space interaction positions extracted from NPC Blender anchors. */
  npcInteractionPoints: NpcInteractionPoint[];
  loaded: {
    ashfallCity: boolean;
    ruinedCity: boolean;
    busStop: boolean;
    buildings: boolean;
  };
}

export function createWorldState(): WorldState {
  return {
    groundMesh: null,
    hasAuthoredColliders: false,
    bounds: null,
    walkableSurfaces: [],
    cameraCollisionMeshes: [],
    ruinedCityMixer: null,
    npcAnimators: [],
    npcAnimatorsById: new Map(),
    npcInteractionPoints: [],
    loaded: {
      ashfallCity: false,
      ruinedCity: false,
      busStop: false,
      buildings: false,
    },
  };
}

export function isWorldLoaded({ loaded }: WorldState) {
  return (
    loaded.ashfallCity && loaded.ruinedCity && loaded.busStop && loaded.buildings
  );
}

export interface SpawnPoint {
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  groundHeightAt: (x: number, z: number) => number | null;
}

/** Everything the loaders are allowed to touch in the running game. */
export interface LoadContext {
  readonly world: WorldState;
  readonly gltfLoader: GLTFLoader;
  readonly environmentRoot: THREE.Group;
  readonly liquids: LiquidRegistry;
  isDisposed(): boolean;
  fail(message: string): void;
  reportAssetProgress(url: string, fraction: number): void;
  streamMeshes(
    root: THREE.Object3D,
    label: string,
    protectedMeshes?: Set<THREE.Mesh>,
  ): void;
  /** Registers colliders for an optional environment asset loaded after startup. */
  registerAdditionalEnvironment(
    root: THREE.Object3D,
    hasAuthoredColliders: boolean,
    ownerId?: string,
  ): void;
  /** Removes the Rapier sector owned by a proximity-loaded environment asset. */
  unregisterAdditionalEnvironment(ownerId: string): boolean;
  /**
   * Registers a separately packaged world asset for load-on-approach and
   * release-after-leaving behavior. The loader settles with a release callback
   * only after the asset and its required dependencies have been prepared.
   */
  registerProximityAsset(
    ownerId: string,
    position: THREE.Vector3,
    loadRadius: number,
    unloadRadius: number,
    label: string,
    load: (settled: (release?: () => void) => void) => void,
    canUnload?: () => boolean,
  ): void;
  /** Allows gameplay state (e.g. an open NPC dialogue) to protect an asset. */
  canUnloadProximityAsset(ownerId: string): boolean;
  /** Removes visibility-streamer references before a streamed root is disposed. */
  unregisterStreamedMeshes(root: THREE.Object3D): number;
  /** Removes showroom collider and lookup references owned by one building. */
  unregisterShowroomVehicles(ownerId: string): void;
  /** Removes an independently loaded NPC and all of its runtime registrations. */
  unregisterNpc(id: string): void;
  includeBounds(box: THREE.Box3): void;
  refreshCameraCollisionMeshes(): void;
  /** Gives a loaded showroom car a solid collider (queued until physics exists). */
  addShowroomVehicle(root: THREE.Object3D, id: string, animations?: THREE.AnimationClip[]): void;
  setSpawnPoint(spawn: SpawnPoint): void;
  /** Starts physics / publishes "ready" once their prerequisites are met. */
  advanceStartup(): void;
}
