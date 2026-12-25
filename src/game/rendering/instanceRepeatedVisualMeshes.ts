import * as THREE from "three";
import {
  getEnvironmentObjectRole,
  getNameTokens,
  isEnvironmentWalkableSurface,
} from "../world/environmentObjectRole";

export interface InstancedVisualOptimizationResult {
  /** Meshes inspected under the supplied root. */
  inspectedMeshes: number;
  /** Original meshes replaced by instanced batches. */
  instancedObjects: number;
  /** Number of InstancedMesh objects created. */
  batchesCreated: number;
  /** Estimated draw calls removed (objects merged into each batch minus one). */
  drawCallsReduced: number;
}

interface MeshBatch {
  sample: THREE.Mesh;
  meshes: THREE.Mesh[];
}

const DYNAMIC_NAME_PARTS = [
  "animated",
  "animation",
  "door",
  "doors",
  "gate",
  "gates",
  "vehicle",
  "vehicles",
  "car",
  "cars",
  "npc",
  "npcs",
  "character",
  "characters",
  "player",
  "players",
  "bus",
  "buses",
  "water",
  "waters",
  "liquid",
  "liquids",
  "trigger",
  "triggers",
  "interaction",
  "interactions",
] as const;

function hasDynamicAncestor(mesh: THREE.Mesh, root: THREE.Object3D): boolean {
  for (
    let current: THREE.Object3D | null = mesh;
    current;
    current = current.parent
  ) {
    if (current !== mesh && current !== root && (current as THREE.Bone).isBone) {
      return true;
    }

    const nameTokens = getNameTokens(current.name);
    if (
      nameTokens.some((token) =>
        (DYNAMIC_NAME_PARTS as readonly string[]).includes(token),
      )
    ) {
      return true;
    }

    const data = current.userData;
    if (
      data.isLiquid ||
      data.isShowroomDisplayVehicle ||
      data.isNpc ||
      data.isPlayer ||
      data.isAnimated ||
      data.isInteractionObject
    ) {
      return true;
    }

    if (current === root) break;
  }

  return false;
}

function isSafeVisualMesh(mesh: THREE.Mesh, root: THREE.Object3D): boolean {
  if (
    !mesh.visible ||
    mesh.children.length > 0 ||
    mesh instanceof THREE.SkinnedMesh ||
    mesh instanceof THREE.InstancedMesh ||
    !mesh.geometry ||
    Array.isArray(mesh.material) ||
    mesh.morphTargetInfluences?.length ||
    Object.keys(mesh.geometry.morphAttributes).length > 0 ||
    mesh.customDepthMaterial ||
    mesh.customDistanceMaterial ||
    mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender
  ) {
    return false;
  }

  const material = mesh.material;
  if (
    material.transparent ||
    !material.visible ||
    material instanceof THREE.ShaderMaterial ||
    material instanceof THREE.RawShaderMaterial
  ) {
    return false;
  }

  // Only explicitly authored Visual branches are eligible. Automatic meshes,
  // Solid meshes, collision helpers, and walkable surfaces stay independent.
  if (getEnvironmentObjectRole(mesh) !== "visual") return false;
  if (isEnvironmentWalkableSurface(mesh)) return false;
  if (Object.keys(mesh.userData).length > 0) return false;
  if (hasDynamicAncestor(mesh, root)) return false;

  return Boolean(mesh.geometry.getAttribute("position"));
}

function getBatchKey(mesh: THREE.Mesh): string {
  const material = mesh.material as THREE.Material;
  return [
    mesh.geometry.uuid,
    material.uuid,
    mesh.castShadow ? "cast" : "no-cast",
    mesh.receiveShadow ? "receive" : "no-receive",
    mesh.renderOrder,
    mesh.layers.mask,
    mesh.frustumCulled ? "frustum" : "no-frustum",
  ].join(":");
}

/**
 * Replaces groups of repeated, static meshes in explicitly tagged Visual
 * branches with THREE.InstancedMesh batches. It keeps original geometry and
 * material references, and bakes each source mesh's transform relative to
 * `root`, so the batch follows the same world placement as the source group.
 *
 * Gameplay meshes are intentionally excluded: this is a render-only pass.
 */
export function instanceRepeatedVisualMeshes(
  root: THREE.Object3D,
  minimumInstances = 4,
): InstancedVisualOptimizationResult {
  const result: InstancedVisualOptimizationResult = {
    inspectedMeshes: 0,
    instancedObjects: 0,
    batchesCreated: 0,
    drawCallsReduced: 0,
  };

  if (!Number.isFinite(minimumInstances) || minimumInstances < 2) {
    throw new RangeError("minimumInstances must be a finite number of at least 2.");
  }

  root.updateWorldMatrix(true, true);
  const groups = new Map<string, MeshBatch>();

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    result.inspectedMeshes += 1;
    if (!isSafeVisualMesh(object, root)) return;

    const key = getBatchKey(object);
    const group = groups.get(key);
    if (group) {
      group.meshes.push(object);
    } else {
      groups.set(key, { sample: object, meshes: [object] });
    }
  });

  const inverseRootWorld = root.matrixWorld.clone().invert();
  const relativeMatrix = new THREE.Matrix4();
  let batchIndex = 0;

  for (const group of groups.values()) {
    if (group.meshes.length < minimumInstances) continue;

    const sample = group.sample;
    const material = sample.material as THREE.Material;
    const transforms: THREE.Matrix4[] = [];

    for (const sourceMesh of group.meshes) {
      relativeMatrix.multiplyMatrices(
        inverseRootWorld,
        sourceMesh.matrixWorld,
      );

      // Negative-scale transforms are intentionally left as separate meshes;
      // mirrored instance transforms are not consistently supported by WebGL.
      if (relativeMatrix.determinant() <= 0) continue;
      transforms.push(relativeMatrix.clone());
    }

    if (transforms.length < minimumInstances) continue;

    const batch = new THREE.InstancedMesh(
      sample.geometry,
      material,
      transforms.length,
    );
    batch.name = `INSTANCED_VISUAL_${batchIndex + 1}_${
      sample.name || "mesh"
    }`.replace(/[^a-zA-Z0-9_\-]/g, "_");
    batch.castShadow = sample.castShadow;
    batch.receiveShadow = sample.receiveShadow;
    batch.renderOrder = sample.renderOrder;
    batch.layers.mask = sample.layers.mask;
    batch.frustumCulled = sample.frustumCulled;
    batch.matrixAutoUpdate = false;
    batch.matrix.identity();
    batch.userData.isInstancedVisualBatch = true;
    batch.userData.sourceMeshCount = transforms.length;

    for (let index = 0; index < transforms.length; index += 1) {
      batch.setMatrixAt(index, transforms[index]);
    }

    batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingBox();
    batch.computeBoundingSphere();
    root.add(batch);

    // Remove only the source meshes represented by valid instance matrices.
    let removed = 0;
    for (const sourceMesh of group.meshes) {
      relativeMatrix.multiplyMatrices(
        inverseRootWorld,
        sourceMesh.matrixWorld,
      );
      if (relativeMatrix.determinant() <= 0) continue;
      sourceMesh.parent?.remove(sourceMesh);
      removed += 1;
    }

    result.batchesCreated += 1;
    result.instancedObjects += removed;
    result.drawCallsReduced += removed - 1;
    batchIndex += 1;
  }

  root.updateWorldMatrix(true, true);
  return result;
}
