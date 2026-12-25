import * as THREE from "three";

export interface WorldMeshStreamerOptions {
  /** Meshes become visible again inside this horizontal distance. */
  loadDistance?: number;
  /** Visible meshes are hidden only after crossing this larger distance. */
  unloadDistance?: number;
  /** How often visibility and detail are recalculated, in seconds. */
  updateInterval?: number;
  /** Beyond this distance, static streamed meshes stop casting/receiving shadows. */
  shadowLodDistance?: number;
}

interface StreamedMesh {
  mesh: THREE.Mesh;
  centerX: number;
  centerZ: number;
  horizontalRadius: number;
  initiallyVisible: boolean;
  initiallyCastShadow: boolean;
  initiallyReceiveShadow: boolean;
  active: boolean;
  fullShadowDetail: boolean;
}

/**
 * Distance-based progressive rendering for static meshes inside existing city
 * GLBs. It changes visibility and shadow detail only; geometry, materials and
 * physics colliders remain loaded and unchanged.
 */
export class WorldMeshStreamer {
  private readonly entries: StreamedMesh[] = [];
  private readonly registered = new WeakSet<THREE.Mesh>();
  private readonly loadDistance: number;
  private readonly unloadDistance: number;
  private readonly updateInterval: number;
  private readonly shadowLodDistance: number;
  private elapsed = 0;

  constructor(options: WorldMeshStreamerOptions = {}) {
    this.loadDistance = Math.max(1, options.loadDistance ?? 145);
    this.unloadDistance = Math.max(
      this.loadDistance + 1,
      options.unloadDistance ?? 175,
    );
    this.updateInterval = Math.max(0.05, options.updateInterval ?? 0.25);
    this.shadowLodDistance = Math.max(1, options.shadowLodDistance ?? 55);
  }

  register(
    root: THREE.Object3D,
    shouldStream: (mesh: THREE.Mesh) => boolean = () => true,
  ): number {
    root.updateWorldMatrix(true, true);
    let added = 0;

    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (this.registered.has(object) || !object.visible || !object.geometry) return;
      if (!shouldStream(object)) return;

      const bounds = new THREE.Box3().setFromObject(object);
      if (bounds.isEmpty()) return;

      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      if (
        !Number.isFinite(center.x) ||
        !Number.isFinite(center.z) ||
        !Number.isFinite(size.x) ||
        !Number.isFinite(size.z)
      ) {
        return;
      }

      this.entries.push({
        mesh: object,
        centerX: center.x,
        centerZ: center.z,
        // Account for the mesh footprint so large buildings remain visible
        // while any part of them is within the streaming radius.
        horizontalRadius: Math.hypot(size.x, size.z) * 0.5,
        initiallyVisible: object.visible,
        initiallyCastShadow: object.castShadow,
        initiallyReceiveShadow: object.receiveShadow,
        active: object.visible,
        fullShadowDetail: true,
      });
      this.registered.add(object);
      added += 1;
    });

    return added;
  }

  update(focus: THREE.Vector3, deltaSeconds: number): number {
    this.elapsed += Math.max(0, Math.min(deltaSeconds, 0.1));
    if (this.elapsed < this.updateInterval) return 0;
    this.elapsed %= this.updateInterval;

    let changed = 0;
    for (const entry of this.entries) {
      if (!entry.mesh.parent) continue;
      const centerDistance = Math.hypot(
        focus.x - entry.centerX,
        focus.z - entry.centerZ,
      );
      const distanceToFootprint = Math.max(
        0,
        centerDistance - entry.horizontalRadius,
      );

      const shouldBeActive = entry.active
        ? distanceToFootprint <= this.unloadDistance
        : distanceToFootprint <= this.loadDistance;

      if (shouldBeActive !== entry.active) {
        entry.active = shouldBeActive;
        entry.mesh.visible = shouldBeActive;
        changed += 1;
      }

      // Shadow LOD keeps nearby objects at full quality while removing
      // expensive shadow participation from static scenery at a distance.
      const shouldUseFullShadowDetail =
        distanceToFootprint <= this.shadowLodDistance;
      if (shouldUseFullShadowDetail !== entry.fullShadowDetail) {
        entry.fullShadowDetail = shouldUseFullShadowDetail;
        entry.mesh.castShadow =
          shouldUseFullShadowDetail && entry.initiallyCastShadow;
        entry.mesh.receiveShadow =
          shouldUseFullShadowDetail && entry.initiallyReceiveShadow;
        changed += 1;
      }
    }

    return changed;
  }

  /**
   * Stops tracking meshes owned by a root that is about to be unloaded.
   * This prevents stale mesh references from accumulating across district
   * reloads and allows a reloaded GLB to register its new mesh objects.
   */
  unregister(root: THREE.Object3D): number {
    const ownedMeshes = new Set<THREE.Mesh>();
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) ownedMeshes.add(object);
    });

    let removed = 0;
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      const entry = this.entries[index];
      if (!ownedMeshes.has(entry.mesh)) continue;
      this.registered.delete(entry.mesh);
      this.entries.splice(index, 1);
      removed += 1;
    }
    return removed;
  }

  get registeredCount(): number {
    return this.entries.length;
  }

  get activeCount(): number {
    let count = 0;
    for (const entry of this.entries) {
      if (entry.active && entry.mesh.parent) count += 1;
    }
    return count;
  }

  dispose(restoreVisibility = true): void {
    if (restoreVisibility) {
      for (const entry of this.entries) {
        if (!entry.mesh.parent) continue;
        entry.mesh.visible = entry.initiallyVisible;
        entry.mesh.castShadow = entry.initiallyCastShadow;
        entry.mesh.receiveShadow = entry.initiallyReceiveShadow;
      }
    }
    this.entries.length = 0;
    this.elapsed = 0;
  }
}
