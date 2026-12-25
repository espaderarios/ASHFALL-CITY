import * as THREE from "three";
import { getNameTokens } from "./environmentObjectRole";
import { getMeshMaterials } from "./meshUtils";
import { debugLog } from "../core/debugLog";

type LiquidKind = "water" | "lava";

const LIQUID_TOKENS = new Set([
  "water", "liquid", "lake", "river", "pond", "sea", "ocean", "pool",
  "puddle", "stream", "swamp", "flood", "canal", "moat", "lagoon", "fluid",
  "sludge", "sewage", "acid", "toxic",
]);
const LAVA_TOKENS = new Set(["lava", "magma"]);
const NOT_LIQUID_TOKENS = new Set([
  "tower", "tank", "bottle", "pipe", "pipes", "pump", "barrel", "bucket",
  "truck", "boat", "ship", "table", "chair", "sign", "building", "house",
  "drum", "canister", "heater", "meter", "stain", "stains", "leak",
]);

function getLiquidNames(mesh: THREE.Mesh, root: THREE.Object3D) {
  const names: string[] = [];
  for (
    let current: THREE.Object3D | null = mesh;
    current && current !== root;
    current = current.parent
  ) {
    names.push(current.name);
  }
  for (const material of getMeshMaterials(mesh)) names.push(material.name);
  return names;
}

function getLiquidKind(
  mesh: THREE.Mesh,
  root: THREE.Object3D,
): LiquidKind | null {
  let kind: LiquidKind | null = null;
  for (const name of getLiquidNames(mesh, root)) {
    for (const token of getNameTokens(name)) {
      if (NOT_LIQUID_TOKENS.has(token)) return null;
      if (LAVA_TOKENS.has(token)) kind = "lava";
      else if (LIQUID_TOKENS.has(token) && kind !== "lava") kind = "water";
    }
  }
  return kind;
}

/** Large, flat, see-through meshes are almost always water or other liquid. */
function inferLiquidMeshes(root: THREE.Object3D) {
  const result: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object.userData.isLiquid) return;
    const seeThrough = getMeshMaterials(object).some(
      (material) =>
        material.transparent ||
        material.opacity < 1 ||
        ((material as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0,
    );
    if (!seeThrough) return;
    for (const name of getLiquidNames(object, root)) {
      if (getNameTokens(name).some((token) => NOT_LIQUID_TOKENS.has(token))) {
        return;
      }
    }
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    if (size.x >= 8 && size.z >= 8 && size.y <= 2) result.push(object);
  });
  return result;
}

/**
 * Liquids exported from Blender/Sketchfab are often invisible in three.js:
 * single-sided planes, transmission materials, zero-alpha colours or hidden
 * parents. Clone their materials (they may be shared with the ground) and
 * make them reliably visible.
 */
function makeLiquidVisible(mesh: THREE.Mesh, root: THREE.Object3D) {
  for (let current: THREE.Object3D | null = mesh; current; current = current.parent) {
    current.visible = true;
    if (current === root) break;
  }
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  // Transparent water does not need to receive the scene shadow map. This
  // avoids an extra shadow pass/material cost without affecting its waves.
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  const hasAlphaVertexColors =
    mesh.geometry.getAttribute("color")?.itemSize === 4;
  const fixed = getMeshMaterials(mesh).map((material) => {
    const liquid = material.clone() as THREE.MeshPhysicalMaterial;
    liquid.visible = true;
    liquid.side = THREE.DoubleSide;
    liquid.transparent = true;
    liquid.alphaTest = 0;
    liquid.depthWrite = false;
    if (typeof liquid.transmission === "number" && liquid.transmission > 0) {
      liquid.transmission = 0;
    }
    if (hasAlphaVertexColors) liquid.vertexColors = false;
    liquid.opacity = THREE.MathUtils.clamp(
      liquid.opacity < 0.2 ? 0.72 : liquid.opacity,
      0.2,
      0.85,
    );
    if (
      liquid.color &&
      !liquid.map &&
      liquid.color.r + liquid.color.g + liquid.color.b < 0.12
    ) {
      liquid.color.set("#2f6b78");
    }
    liquid.polygonOffset = true;
    liquid.polygonOffsetFactor = -2;
    liquid.polygonOffsetUnits = -2;
    liquid.needsUpdate = true;
    return liquid;
  });
  mesh.material = Array.isArray(mesh.material) ? fixed : fixed[0];
}

/** Every liquid mesh in the world, used for rendering fixes and swimming. */
export class LiquidRegistry {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly bounds = new Map<THREE.Mesh, THREE.Box3>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDirection = new THREE.Vector3(0, -1, 0);

  get count() {
    return this.meshes.length;
  }

  /** Call after anything that contains liquid meshes has moved. */
  refreshBounds() {
    for (const mesh of this.meshes) {
      mesh.updateWorldMatrix(true, false);
      this.bounds.set(mesh, new THREE.Box3().setFromObject(mesh));
    }
  }

  register(
    root: THREE.Object3D,
    options: { label: string; fixVisibility: boolean; infer: boolean },
  ) {
    root.updateMatrixWorld(true);
    const found: THREE.Mesh[] = [];
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.isLiquid) return;
      const kind = getLiquidKind(object, root);
      if (!kind) return;
      object.userData.isLiquid = true;
      object.userData.swimmable = kind === "water";
      found.push(object);
    });
    let inferred = false;
    if (found.length === 0 && options.infer) {
      for (const mesh of inferLiquidMeshes(root)) {
        mesh.userData.isLiquid = true;
        mesh.userData.swimmable = true;
        found.push(mesh);
        inferred = true;
      }
    }
    for (const mesh of found) {
      if (options.fixVisibility) makeLiquidVisible(mesh, root);
      this.meshes.push(mesh);
    }
    this.refreshBounds();
    debugLog(
      `[world] ${options.label}: ${found.length} liquid mesh(es)${inferred ? " (inferred from transparent flat meshes)" : ""}${options.fixVisibility ? ", made visible" : ""}.`,
      found.map((mesh) => {
        const size = (this.bounds.get(mesh) ?? new THREE.Box3()).getSize(
          new THREE.Vector3(),
        );
        return {
          name: mesh.name,
          swimmable: mesh.userData.swimmable === true,
          size: [size.x, size.y, size.z].map((value) => Number(value.toFixed(1))),
        };
      }),
    );
  }

  /** Height of the highest swimmable surface at (x, z), or null on dry land. */
  getSurfaceY(x: number, z: number): number | null {
    let best: number | null = null;
    for (const mesh of this.meshes) {
      if (mesh.userData.swimmable !== true) continue;
      const box = this.bounds.get(mesh);
      if (!box || box.isEmpty()) continue;
      if (
        x < box.min.x - 0.3 || x > box.max.x + 0.3 ||
        z < box.min.z - 0.3 || z > box.max.z + 0.3
      ) continue;
      this.rayOrigin.set(x, box.max.y + 25, z);
      this.raycaster.near = 0;
      this.raycaster.far = Infinity;
      this.raycaster.set(this.rayOrigin, this.rayDirection);
      const hit = this.raycaster.intersectObject(mesh, false)[0];
      let surfaceY: number | null = hit ? hit.point.y : null;
      // Thin planes can miss a single-sided ray; use their top instead.
      if (surfaceY === null && box.max.y - box.min.y <= 0.6) surfaceY = box.max.y;
      if (surfaceY !== null && (best === null || surfaceY > best)) best = surfaceY;
    }
    return best;
  }
}
