import * as THREE from "three";
import type { NpcDefinition } from "../dialogue/dialogueTypes";
import { disposeObject } from "../../core/disposeObject";
import type { LoadContext } from "../../world/loaders/loadContext";
import { NpcAnimator } from "./NpcAnimator";

function normalizeNodeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findAnchor(root: THREE.Object3D, requestedName: string) {
  const exact = root.getObjectByName(requestedName);
  if (exact) return exact;
  const normalizedRequested = normalizeNodeName(requestedName);
  let match: THREE.Object3D | undefined;
  root.traverse((object) => {
    if (!match && object.name && normalizeNodeName(object.name) === normalizedRequested) {
      match = object;
    }
  });
  return match;
}

/** Loads a standalone NPC GLB at a named Empty inside a building GLB. */
export function loadNpcCharacter(
  context: LoadContext,
  anchorSearchRoot: THREE.Object3D,
  npc: NpcDefinition,
): void {
  const anchor = findAnchor(anchorSearchRoot, npc.anchorObjectName);
  if (!anchor) {
    const candidates: string[] = [];
    anchorSearchRoot.traverse((object) => {
      if (object.name && /npc|dealer|anchor/i.test(object.name)) candidates.push(object.name);
    });
    console.error(
      `[NPC] Could not find anchor "${npc.anchorObjectName}" for ${npc.name}. ` +
        `NPC/dealer candidates in the building: ${candidates.join(", ") || "(none)"}.`,
    );
    return;
  }

  context.reportAssetProgress(npc.assetPath, 0);
  context.gltfLoader.load(
    npc.assetPath,
    (gltf) => {
      if (context.isDisposed() || !anchorSearchRoot.parent) {
        disposeObject(gltf.scene);
        context.reportAssetProgress(npc.assetPath, 1);
        return;
      }

      const model = gltf.scene;
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      if (!Number.isFinite(size.y) || size.y <= 0) {
        console.error(`[NPC] ${npc.name} GLB has invalid dimensions; it was not added to the scene.`);
        disposeObject(model);
        context.reportAssetProgress(npc.assetPath, 1);
        return;
      }

      // Normalize the model's height and align its feet with the Empty origin.
      const targetHeight = npc.modelHeight ?? 2.1;
      const scale = targetHeight / size.y;
      const center = bounds.getCenter(new THREE.Vector3());
      const visual = new THREE.Group();
      visual.name = `NPC_Visual_${npc.id}`;
      visual.scale.setScalar(scale);
      visual.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      visual.add(model);

      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = false;
      });

      // Get the anchor's final transform after the Ruined City placement/scale.
      anchor.updateWorldMatrix(true, false);
      const anchorWorldPosition = anchor.getWorldPosition(new THREE.Vector3());
      const anchorWorldQuaternion = anchor.getWorldQuaternion(new THREE.Quaternion());

      // Parent outside the 3x-scaled Ruined City so the NPC stays human-sized.
      const npcRoot = new THREE.Group();
      npcRoot.name = `NPC_${npc.id}`;
      npcRoot.userData.npcId = npc.id;
      context.environmentRoot.add(npcRoot);
      context.environmentRoot.updateWorldMatrix(true, false);
      npcRoot.position.copy(context.environmentRoot.worldToLocal(anchorWorldPosition));
      const parentWorldQuaternion = context.environmentRoot.getWorldQuaternion(new THREE.Quaternion());
      npcRoot.quaternion.copy(parentWorldQuaternion.invert().multiply(anchorWorldQuaternion));
      npcRoot.add(visual);
      npcRoot.updateWorldMatrix(true, true);

      const animator = new NpcAnimator(model, gltf.animations ?? []);
      const startedIdle = animator.play("Idle", 0);
      if (!startedIdle) {
        console.warn(
          `[NPC] ${npc.name} loaded, but no Idle animation was found. Available GLB clips: ` +
            `${(gltf.animations ?? []).map((clip) => clip.name).join(", ") || "(none)"}.`,
        );
      }
      context.world.npcAnimators.push(animator);
      context.world.npcAnimatorsById.set(npc.id, animator);
      context.world.npcInteractionPoints.push({
        id: npc.id,
        name: npc.name,
        prompt: npc.interactionPrompt,
        position: anchorWorldPosition.clone(),
        radius: npc.interactionRadius ?? 4.2,
      });
      context.streamMeshes(npcRoot, `NPC ${npc.name}`);
      context.reportAssetProgress(npc.assetPath, 1);
      console.info(`[NPC] Loaded ${npc.name} at anchor "${anchor.name}" and registered interaction range.`, {
        position: anchorWorldPosition.toArray(),
        height: targetHeight,
        animations: (gltf.animations ?? []).map((clip) => clip.name),
      });
    },
    (event) => {
      if (event.lengthComputable) context.reportAssetProgress(npc.assetPath, event.loaded / event.total);
    },
    (error) => {
      if (context.isDisposed()) return;
      context.reportAssetProgress(npc.assetPath, 1);
      console.error(
        `[NPC] Could not load ${npc.name} from ${npc.assetPath}. Check the exact R2/public asset path and filename.`,
        error,
      );
    },
  );
}
