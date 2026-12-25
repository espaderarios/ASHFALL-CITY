import * as THREE from "three";
import type { RootMotion } from "../../player/animationClips";

const UP = new THREE.Vector3(0, 1, 0);
/** Clip-time window, as fractions, in which the root changes height. */
const HEIGHT_WINDOW: [number, number] = [0.25, 0.65];
/** Fraction of the clip used to absorb any gap between actual and authored pose. */
const BLEND_FRACTION = 0.3;

const ramp = (value: number, from: number, to: number) =>
  THREE.MathUtils.smoothstep(value, from, to);

/**
 * Moves the player root along the path authored in an enter / exit clip, so
 * the body and the root always agree.
 *
 * The seat end of the path is pinned to the seat. At the other end the path is
 * eased onto the actual position (where Dmitri walked to, or a free exit spot).
 */
export class VehicleTransition {
  private readonly startPosition = new THREE.Vector3();
  private readonly startRotation = new THREE.Quaternion();
  private readonly seatPosition = new THREE.Vector3();
  private readonly seatRotation = new THREE.Quaternion();
  private readonly baseRotation = new THREE.Quaternion();
  private readonly origin = new THREE.Vector3();
  private readonly reference = new THREE.Vector3();
  private readonly endPosition = new THREE.Vector3();
  private readonly endRotation = new THREE.Quaternion();
  private readonly endCorrection = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly lever = new THREE.Vector3();
  private readonly turnRotation = new THREE.Quaternion();
  private motion: RootMotion | null = null;
  private entering = true;

  /** `reference` is the in-place hips position in rig space. */
  begin(options: {
    entering: boolean;
    motion: RootMotion | null;
    reference: THREE.Vector3;
    startPosition: THREE.Vector3;
    startRotation: THREE.Quaternion;
    seatPosition: THREE.Vector3;
    seatRotation: THREE.Quaternion;
    /** Exit only: ground height, and the fallback spot without root motion. */
    exitPosition?: THREE.Vector3;
    exitRotation?: THREE.Quaternion;
  }) {
    const { entering, motion, seatPosition, seatRotation } = options;
    this.entering = entering;
    this.motion = motion;
    this.reference.copy(options.reference).setY(0);
    this.startPosition.copy(options.startPosition);
    this.startRotation.copy(options.startRotation);
    this.seatPosition.copy(seatPosition);
    this.seatRotation.copy(seatRotation);
    this.endCorrection.set(0, 0, 0);
    this.endPosition.copy(entering ? seatPosition : options.exitPosition!);
    this.endRotation.copy(entering ? seatRotation : options.exitRotation!);
    if (!motion) return;

    // Choose the heading and origin that put the seated end of the clip on the seat.
    const seatTime = entering ? motion.duration : 0;
    this.baseRotation
      .copy(seatRotation)
      .multiply(this.turnRotation.setFromAxisAngle(UP, -motion.turn(seatTime)));
    motion.travel(seatTime, this.scratch).add(this.reference).applyQuaternion(this.baseRotation);
    this.origin
      .copy(this.reference)
      .applyQuaternion(seatRotation)
      .add(seatPosition)
      .sub(this.scratch);

    if (!entering) {
      const groundY = options.exitPosition!.y;
      this.authoredPose(motion.duration, this.endPosition, this.endRotation);
      this.endPosition.y = groundY;
    }
  }

  /** Where the root will be when the clip ends. */
  get destination() {
    return this.endPosition;
  }

  get destinationRotation() {
    return this.endRotation;
  }

  /** Eases the end of an exit onto `position` (used if the authored spot is blocked). */
  redirect(position: THREE.Vector3) {
    this.endCorrection.copy(position).sub(this.endPosition).setY(0);
    this.endPosition.add(this.endCorrection);
  }

  apply(player: THREE.Object3D, time: number) {
    const motion = this.motion;
    if (!motion) return;
    const progress = THREE.MathUtils.clamp(time / motion.duration, 0, 1);
    const height = ramp(progress, ...HEIGHT_WINDOW);
    this.authoredPose(time, player.position, player.quaternion);

    if (this.entering) {
      this.authoredPose(0, this.scratch, this.turnRotation);
      const remaining = 1 - ramp(progress, 0, BLEND_FRACTION);
      player.position.x += (this.startPosition.x - this.scratch.x) * remaining;
      player.position.z += (this.startPosition.z - this.scratch.z) * remaining;
      player.quaternion.slerp(this.startRotation, 1 - ramp(progress, 0, 0.12));
      player.position.y = THREE.MathUtils.lerp(
        this.startPosition.y,
        this.seatPosition.y,
        height,
      );
    } else {
      player.position.addScaledVector(
        this.endCorrection,
        ramp(progress, 1 - BLEND_FRACTION, 1),
      );
      player.position.y = THREE.MathUtils.lerp(
        this.seatPosition.y,
        this.endPosition.y,
        height,
      );
    }
  }

  private authoredPose(time: number, position: THREE.Vector3, rotation: THREE.Quaternion) {
    const motion = this.motion!;
    rotation
      .copy(this.baseRotation)
      .multiply(this.turnRotation.setFromAxisAngle(UP, motion.turn(time)));
    motion
      .travel(time, position)
      .add(this.reference)
      .applyQuaternion(this.baseRotation)
      .add(this.origin);
    // The hips are slightly off the rig origin; keep them on the path as he turns.
    position.sub(this.lever.copy(this.reference).applyQuaternion(rotation));
  }
}
