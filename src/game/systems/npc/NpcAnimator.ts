import * as THREE from "three";

function normalizeAnimationName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Controls one NPC's GLTF animations (for example, Idle and Talking). */
export class NpcAnimator {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private readonly worldPosition = new THREE.Vector3();
  private accumulatedDeltaSeconds = 0;
  private shadowCastingEnabled: boolean | null = null;

  // Animation update rates are reduced with distance. The rendered scene still
  // runs at the normal frame rate; only this NPC's AnimationMixer is throttled.
  private static readonly NEAR_DISTANCE = 35;
  private static readonly MID_DISTANCE = 80;
  private static readonly FAR_DISTANCE = 150;
  private static readonly NEAR_INTERVAL = 1 / 60;
  private static readonly MID_INTERVAL = 1 / 30;
  private static readonly FAR_INTERVAL = 1 / 12;
  private static readonly VERY_FAR_INTERVAL = 1 / 4;
  private static readonly SHADOW_ENABLE_DISTANCE = 48;
  private static readonly SHADOW_DISABLE_DISTANCE = 58;

  constructor(
    private readonly animatedRoot: THREE.Object3D,
    clips: THREE.AnimationClip[],
  ) {
    this.mixer = new THREE.AnimationMixer(animatedRoot);
    for (const clip of clips) {
      if (!clip.name || clip.duration <= 0 || clip.tracks.length === 0) continue;
      const key = normalizeAnimationName(clip.name);
      if (this.actions.has(key)) {
        console.warn(`[NPC animation] Duplicate clip name "${clip.name}"; keeping the first one.`);
        continue;
      }
      this.actions.set(key, this.mixer.clipAction(clip));
    }
  }

  has(name: string): boolean {
    return this.findAction(name) !== null;
  }

  /** Plays a looping NPC state. This can switch from Idle to Talking later. */
  play(name: string, fadeSeconds = 0.2): boolean {
    const nextAction = this.findAction(name);
    if (!nextAction) {
      console.warn(
        `[NPC animation] Could not find "${name}". Available clips: ${[...this.actions.keys()].join(", ") || "(none)"}.`,
      );
      return false;
    }

    if (this.currentAction === nextAction && nextAction.isRunning()) return true;

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setLoop(THREE.LoopRepeat, Infinity);
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    if (fadeSeconds > 0) nextAction.fadeIn(fadeSeconds);
    else nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (this.currentAction && this.currentAction !== nextAction) {
      if (fadeSeconds > 0) this.currentAction.fadeOut(fadeSeconds);
      else this.currentAction.stop();
    }
    this.currentAction = nextAction;
    return true;
  }

  /**
   * Updates animation at a distance-appropriate rate. Nearby NPCs animate at
   * full rate; distant NPCs use fewer mixer updates while preserving elapsed
   * animation time. NPCs beyond the shadow range stop casting world shadows.
   */
  update(deltaSeconds: number, referencePosition?: THREE.Vector3): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    const safeDelta = Math.min(deltaSeconds, 0.1);
    let interval = NpcAnimator.NEAR_INTERVAL;

    if (referencePosition) {
      this.animatedRoot.getWorldPosition(this.worldPosition);
      const distanceSquared = this.worldPosition.distanceToSquared(referencePosition);

      if (distanceSquared <= NpcAnimator.NEAR_DISTANCE ** 2) {
        interval = NpcAnimator.NEAR_INTERVAL;
      } else if (distanceSquared <= NpcAnimator.MID_DISTANCE ** 2) {
        interval = NpcAnimator.MID_INTERVAL;
      } else if (distanceSquared <= NpcAnimator.FAR_DISTANCE ** 2) {
        interval = NpcAnimator.FAR_INTERVAL;
      } else {
        interval = NpcAnimator.VERY_FAR_INTERVAL;
      }

      // Hysteresis prevents cast-shadow flags from toggling repeatedly when
      // the player moves around the distance boundary.
      const shadowThreshold = this.shadowCastingEnabled === false
        ? NpcAnimator.SHADOW_ENABLE_DISTANCE
        : NpcAnimator.SHADOW_DISABLE_DISTANCE;
      this.setShadowCasting(distanceSquared <= shadowThreshold ** 2);
    } else {
      this.setShadowCasting(true);
    }

    this.accumulatedDeltaSeconds += safeDelta;
    if (this.accumulatedDeltaSeconds + 1e-6 < interval) return;

    // Pass the accumulated time rather than dropping elapsed time between
    // throttled updates. This keeps animation playback speed consistent.
    const updateDelta = this.accumulatedDeltaSeconds;
    this.accumulatedDeltaSeconds = 0;
    this.mixer.update(updateDelta);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.animatedRoot);
    this.actions.clear();
    this.currentAction = null;
    this.accumulatedDeltaSeconds = 0;
  }

  private setShadowCasting(enabled: boolean): void {
    if (this.shadowCastingEnabled === enabled) return;
    this.shadowCastingEnabled = enabled;
    this.animatedRoot.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = enabled;
    });
  }

  private findAction(name: string): THREE.AnimationAction | null {
    const requested = normalizeAnimationName(name);
    const exact = this.actions.get(requested);
    if (exact) return exact;
    for (const [clipName, action] of this.actions) {
      if (clipName.includes(requested)) return action;
    }
    return null;
  }
}
