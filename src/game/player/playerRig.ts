import * as THREE from "three";
import { PLAYER_TURN_SPEED } from "./animations";

/**
 * The player's scene object plus its facing. `yaw` is the gameplay heading;
 * `forwardYawOffset` corrects for the direction the character model faces.
 */
export class PlayerRig {
  readonly object = new THREE.Group();
  yaw = 0;
  forwardYawOffset = -Math.PI / 2;
  /** Third-person camera heading; held still while the player turns in place. */
  cameraYaw = this.forwardYawOffset;
  visual: THREE.Group | null = null;
  readonly visualScale = new THREE.Vector3(1, 1, 1);
  headBone: THREE.Bone | null = null;

  private readonly yawAxis = new THREE.Vector3(0, 1, 0);
  private readonly euler = new THREE.Euler();

  get facingYaw() {
    return this.yaw + this.forwardYawOffset;
  }

  applyYaw() {
    this.object.quaternion.setFromAxisAngle(this.yawAxis, this.yaw);
  }

  /** Reads the heading back from the object after it was rotated directly. */
  syncYawFromObject() {
    this.yaw = this.euler.setFromQuaternion(this.object.quaternion, "YXZ").y;
    this.resetCameraYaw();
  }

  resetCameraYaw() {
    this.cameraYaw = this.facingYaw;
  }

  /** Turns toward `targetYaw` at the player's turn speed. True once facing it. */
  rotateToward(targetYaw: number, delta: number) {
    const difference = Math.atan2(
      Math.sin(targetYaw - this.yaw),
      Math.cos(targetYaw - this.yaw),
    );
    this.yaw += THREE.MathUtils.clamp(
      difference,
      -PLAYER_TURN_SPEED * delta,
      PLAYER_TURN_SPEED * delta,
    );
    this.applyYaw();
    return Math.abs(difference) <= 0.08;
  }
}
