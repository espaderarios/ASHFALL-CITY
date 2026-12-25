import * as THREE from "three";
import type { GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeObject } from "../core/disposeObject";
import { PLAYER_MODEL_HEIGHT } from "./animations";
import type { CharacterAnimator } from "./characterAnimator";
import type { PlayerRig } from "./playerRig";

const CHARACTER_ASSET = "/assets/characters/Dmitri.glb";

interface PlayerCharacterOptions {
  gltfLoader: GLTFLoader;
  rig: PlayerRig;
  animator: CharacterAnimator;
  isDisposed: () => boolean;
  fail: (message: string) => void;
  reportAssetProgress: (url: string, fraction: number) => void;
  onAnimationFinished: (action: THREE.AnimationAction) => void;
  onLoaded: () => void;
}

/** Loads Dmitri.glb into the rig, scaled so his feet sit at the rig origin. */
export function loadPlayerCharacter(options: PlayerCharacterOptions) {
  const { gltfLoader, isDisposed, fail, reportAssetProgress } = options;
  gltfLoader.load(
    CHARACTER_ASSET,
    (gltf) => {
      if (isDisposed()) {
        disposeObject(gltf.scene);
        return;
      }
      attachCharacter(gltf, options);
    },
    (event) => {
      if (event.lengthComputable) {
        reportAssetProgress(CHARACTER_ASSET, event.loaded / event.total);
      }
    },
    (error) => {
      if (isDisposed()) return;
      console.error("Failed to load Dmitri.glb.", error);
      fail("Could not load Dmitri.glb. Check the character asset and network, then retry.");
    },
  );
}

function attachCharacter(gltf: GLTF, options: PlayerCharacterOptions) {
  const { rig, animator } = options;
  const model = gltf.scene;
  model.rotation.y = Math.PI;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) {
    console.error("Dmitri.glb has invalid dimensions and could not be displayed.");
    options.fail("Dmitri.glb has invalid dimensions and could not be loaded.");
    disposeObject(model);
    return;
  }

  const center = bounds.getCenter(new THREE.Vector3());
  const scale = PLAYER_MODEL_HEIGHT / size.y;
  const visual = new THREE.Group();
  visual.name = "DmitriVisual";
  visual.scale.setScalar(scale);
  visual.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  visual.add(model);
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      // Keep the character's shadow on the environment, but avoid the extra
      // per-fragment cost of receiving environment shadows on every mesh.
      object.castShadow = true;
      object.receiveShadow = false;
    }
  });
  rig.visual = visual;
  rig.visualScale.copy(visual.scale);

  const { hips, head } = findBones(model);
  rig.headBone = head;
  if (!hips) {
    console.error("Dmitri.glb is missing the Hips bone required to align vehicle root motion.");
  }

  animator.load(
    model,
    gltf.animations ?? [],
    hips,
    visual,
    options.onAnimationFinished,
  );
  animator.play("Idle", true);

  rig.object.add(visual);
  rig.object.updateWorldMatrix(true, true);
  if (hips) alignForwardDirection(rig, hips);
  rig.resetCameraYaw();

  options.onLoaded();
}

function findBones(model: THREE.Object3D) {
  let hips: THREE.Bone | null = null;
  let head: THREE.Bone | null = null;
  model.traverse((object) => {
    if (!(object instanceof THREE.Bone)) return;
    if (!hips && object.name.toLowerCase().endsWith("hips")) hips = object;
    if (!head && /head$/i.test(object.name)) head = object;
  });
  // TypeScript cannot see assignments made inside the traverse callback.
  return { hips: hips as THREE.Bone | null, head: head as THREE.Bone | null };
}

/** Derives which way the model faces from its hips bone. */
function alignForwardDirection(rig: PlayerRig, hips: THREE.Bone) {
  const forward = new THREE.Vector3();
  hips.getWorldDirection(forward);
  forward.y = 0;
  if (forward.lengthSq() <= 1e-6) return;
  forward.normalize();
  rig.forwardYawOffset = Math.atan2(-forward.x, -forward.z) - rig.yaw;
}
