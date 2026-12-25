import * as THREE from "three";
import { REQUIRED_CHARACTER_ANIMATIONS, type CharacterAnimation } from "./animations";
import {
  hipsYaw,
  makeInPlaceVehicleClip,
  normalizeAnimationClipName,
  resolveCharacterAnimationName,
  type HipsSpace,
  type RootMotion,
} from "./animationClips";
import { debugLog } from "../core/debugLog";

/** Playback speed of the enter / exit clips. 1 is the authored speed. */
const VEHICLE_CLIP_SPEED = 1;

/** Owns the player's mixer and maps GLB clips to gameplay animation names. */
export class CharacterAnimator {
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<CharacterAnimation, THREE.AnimationAction>();
  // Every clip in the GLB, including ones no gameplay state uses yet.
  private readonly allActions = new Map<string, THREE.AnimationAction>();
  private readonly reportedMissing = new Set<CharacterAnimation>();
  private active: THREE.AnimationAction | null = null;
  private readonly rootMotions = new Map<CharacterAnimation, RootMotion>();
  private hipsSpace: HipsSpace | null = null;
  /** Height of the hips above the rig origin in the seated pose. */
  seatedHipsHeight = 0;
  /** Where the in-place vehicle clips hold the hips, in rig space. */
  readonly hipsReference = new THREE.Vector3();

  load(
    model: THREE.Object3D,
    clips: THREE.AnimationClip[],
    hips: THREE.Object3D | null,
    visual: THREE.Object3D,
    onFinished: (action: THREE.AnimationAction) => void,
  ) {
    const mixer = new THREE.AnimationMixer(model);
    this.mixer = mixer;
    if (clips.length === 0) {
      console.error(
        "Dmitri.glb loaded, but it contains no embedded animation clips. " +
          "Export the character with all actions included in the GLB.",
      );
    }
    this.hipsSpace = hips ? this.measureHips(hips, visual, clips) : null;
    clips.forEach((clip, index) => this.addClip(mixer, clip, index));
    mixer.addEventListener(
      "finished",
      (event: THREE.AnimationMixerEventMap["finished"]) => onFinished(event.action),
    );
    this.logRegistration(clips.length);
  }

  get size() {
    return this.actions.size;
  }

  get(animation: CharacterAnimation) {
    return this.actions.get(animation);
  }

  rootMotion(animation: CharacterAnimation) {
    return this.rootMotions.get(animation) ?? null;
  }

  has(animation: CharacterAnimation) {
    return this.actions.has(animation);
  }

  is(action: THREE.AnimationAction, animation: CharacterAnimation) {
    return action === this.actions.get(animation);
  }

  isActive(animation: CharacterAnimation) {
    return this.active !== null && this.active === this.actions.get(animation);
  }

  /** Cross-fades to an animation. Returns false if the GLB does not have it. */
  play(animation: CharacterAnimation, looping: boolean, fadeSeconds = 0.2) {
    const action = this.actions.get(animation);
    if (!action) {
      this.reportMissing(animation);
      return false;
    }
    if (action === this.active) return true;

    action.enabled = true;
    action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, looping ? Infinity : 1);
    action.clampWhenFinished = !looping;
    const timeScale =
      animation === "Opening Car" || animation === "Exiting Car"
        ? VEHICLE_CLIP_SPEED
        : 1;
    action.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play();
    if (this.active) action.crossFadeFrom(this.active, fadeSeconds, false);
    this.active = action;
    return true;
  }

  update(delta: number) {
    this.mixer?.update(delta);
  }

  stop() {
    this.mixer?.stopAllAction();
  }

  private addClip(
    mixer: THREE.AnimationMixer,
    sourceClip: THREE.AnimationClip,
    index: number,
  ) {
    const clipName = sourceClip.name?.trim() || `Unnamed animation ${index + 1}`;
    const canonicalName = resolveCharacterAnimationName(clipName);
    const isTransition =
      canonicalName === "Opening Car" || canonicalName === "Exiting Car";
    const inPlace =
      this.hipsSpace && (isTransition || canonicalName === "Driving")
        ? makeInPlaceVehicleClip(sourceClip, this.hipsSpace, isTransition)
        : null;
    const action = mixer.clipAction(inPlace?.clip ?? sourceClip);
    action.enabled = true;
    this.allActions.set(
      this.allActions.has(clipName) ? `${clipName} (#${index + 1})` : clipName,
      action,
    );

    if (!canonicalName) return;

    const isExactName =
      normalizeAnimationClipName(clipName) ===
      normalizeAnimationClipName(canonicalName);
    if (!this.actions.has(canonicalName) || isExactName) {
      this.actions.set(canonicalName, action);
      if (isTransition && inPlace?.rootMotion) {
        this.rootMotions.set(canonicalName, inPlace.rootMotion);
      }
    } else if (import.meta.env.DEV) {
      console.warn(
        `[animation] More than one GLB clip maps to "${canonicalName}". ` +
          `Keeping "${clipName}" only if it is the exact canonical name.`,
      );
    }
  }

  /** Call before the visual is parented, so its world space is rig space. */
  private measureHips(
    hips: THREE.Object3D,
    visual: THREE.Object3D,
    clips: THREE.AnimationClip[],
  ): HipsSpace {
    visual.updateMatrixWorld(true);
    const parentToRig = (hips.parent ?? visual).matrixWorld.clone();
    const bindPosition = hips.position.clone();

    const driving = clips.find(
      (clip) => resolveCharacterAnimationName(clip.name) === "Driving",
    );
    const position = bindPosition.clone();
    const rotation = hips.quaternion.clone();
    for (const track of driving?.tracks ?? []) {
      const name = track.name.toLowerCase();
      if (!name.includes("hips")) continue;
      if (name.endsWith(".position")) position.fromArray(track.values);
      if (name.endsWith(".quaternion")) rotation.fromArray(track.values);
    }

    this.hipsReference.copy(bindPosition).applyMatrix4(parentToRig);
    this.seatedHipsHeight = position.applyMatrix4(parentToRig).y;
    return {
      parentToRig,
      bindPosition,
      referenceYaw: hipsYaw(rotation, parentToRig),
    };
  }

  private logRegistration(clipCount: number) {
    debugLog(
      `[animation] Registered ${clipCount} clip(s) from Dmitri.glb: ` +
        `${[...this.allActions.keys()].join(", ") || "none"}.`,
    );
    debugLog(
      `[animation] Available gameplay actions: ` +
        `${[...this.actions.keys()].join(", ") || "none"}.`,
    );
    const missing = REQUIRED_CHARACTER_ANIMATIONS.filter(
      (animation) => !this.actions.has(animation),
    );
    if (missing.length > 0) {
      console.warn(
        `[animation] Missing expected action name(s): ${missing.join(", ")}. ` +
          `Check the clip names in Dmitri.glb or add their aliases to CHARACTER_ANIMATION_ALIASES.`,
      );
    }
  }

  private reportMissing(animation: CharacterAnimation) {
    if (this.reportedMissing.has(animation)) return;
    this.reportedMissing.add(animation);
    console.error(
      `Dmitri.glb is missing the "${animation}" animation mapping. ` +
        `Mapped actions: ${[...this.actions.keys()].join(", ") || "none"}. ` +
        `All clips: ${[...this.allActions.keys()].join(", ") || "none"}.`,
    );
  }
}
