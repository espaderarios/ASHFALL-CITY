import type { CharacterStateMachine } from "../systems/vehicles/characterState";
import type { CharacterAnimator } from "./characterAnimator";

const BREATHING_AFTER_RUN_SECONDS = 5;

interface Locomotion {
  isSwimming: boolean;
  /** Whether the last physics step moved the player. */
  moved: boolean;
  /** Undefined until the physics controller exists. */
  grounded: boolean | undefined;
  runHeld: boolean;
}

/** Picks the on-foot animation and keeps the walking / idle state in step. */
export class LocomotionAnimation {
  private breathingRemaining = 0;

  constructor(
    private readonly animator: CharacterAnimator,
    private readonly state: CharacterStateMachine,
  ) {}

  reset() {
    this.breathingRemaining = 0;
  }

  update(delta: number, { isSwimming, moved, grounded, runHeld }: Locomotion) {
    const { animator, state } = this;

    if (isSwimming) {
      // Water above the head: swim while moving, tread water when idle.
      this.breathingRemaining = 0;
      state.set(moved ? "walking" : "idle");
      if (
        !animator.play(moved ? "Swimming" : "Treading Water", true) &&
        !animator.play(moved ? "Treading Water" : "Swimming", true)
      ) {
        animator.play("Idle", true);
      }
      return;
    }

    if (grounded === false) {
      this.breathingRemaining = 0;
      animator.play("Jumping", false);
      return;
    }

    const isMoving = grounded === true && moved;
    state.set(isMoving ? "walking" : "idle");
    if (animator.size === 0) return;

    if (isMoving) {
      this.breathingRemaining = 0;
      animator.play(runHeld ? "Running" : "Walking", true);
    } else if (animator.isActive("Running") && animator.has("Breathing Idle")) {
      // Without a breathing clip, fall through to Idle instead of running on the spot.
      this.breathingRemaining = BREATHING_AFTER_RUN_SECONDS;
      animator.play("Breathing Idle", true);
    } else {
      this.breathingRemaining = Math.max(0, this.breathingRemaining - delta);
      animator.play(this.breathingRemaining > 0 ? "Breathing Idle" : "Idle", true);
    }
  }
}
