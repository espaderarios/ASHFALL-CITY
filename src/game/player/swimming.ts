import * as THREE from "three";
import {
  MAX_OXYGEN_SECONDS,
  MAX_SWIM_DIVE_DEPTH,
  OXYGEN_DRAIN_PER_SECOND,
  OXYGEN_REFILL_PER_SECOND,
  SWIM_BED_CLEARANCE,
  SWIM_DIVE_SPEED,
  SWIM_ENTER_DEPTH,
  SWIM_EXIT_DEPTH,
  SWIM_FEET_BELOW_SURFACE_SWIMMING,
  SWIM_FEET_BELOW_SURFACE_TREADING,
} from "../config";
import type { PlayerPhysicsController } from "../physics/playerPhysicsController";
import type { LiquidRegistry } from "../world/liquids";
import { PLAYER_MODEL_HEIGHT } from "./animations";
import { debugLog } from "../core/debugLog";

export interface SwimStatus {
  oxygenSeconds: number;
  maxOxygenSeconds: number;
  depth: number;
  headSubmerged: boolean;
  emergencyAscent: boolean;
}

interface SwimInput {
  onFoot: boolean;
  moving: boolean;
  diveHeld: boolean;
  surfaceHeld: boolean;
}

/** Water depth, swim / dive state and oxygen. */
export class SwimSystem {
  isSwimming = false;
  waterDepth = 0;

  private surfaceY: number | null = null;
  private sampleX = Number.NaN;
  private sampleZ = Number.NaN;
  private sampleCountdown = 0;
  private diveDepth = 0;
  private oxygenSeconds = MAX_OXYGEN_SECONDS;
  private emergencyAscent = false;
  private headSubmerged = false;
  private statusSignature = "inactive";

  constructor(
    private readonly liquids: LiquidRegistry,
    private readonly setUnderwaterLighting: (enabled: boolean) => void,
    private readonly onStatusChange: (status: SwimStatus | null) => void,
  ) {}

  update(
    delta: number,
    controller: PlayerPhysicsController | null,
    { onFoot, moving, diveHeld, surfaceHeld }: SwimInput,
  ) {
    if (!controller || !controller.isEnabled || !onFoot || this.liquids.count === 0) {
      this.leaveWater(controller);
      return;
    }

    const feet = controller.position;
    this.sampleSurface(feet);
    const surfaceY = this.surfaceY;
    if (surfaceY === null || (!this.isSwimming && feet.y > surfaceY - 0.1)) {
      this.leaveWater(controller);
      return;
    }

    const bedY = controller.getGroundHeightBelow(feet.x, surfaceY, feet.z);
    this.waterDepth = bedY === null ? 999 : surfaceY - bedY;

    if (!this.isSwimming && this.waterDepth >= SWIM_ENTER_DEPTH) {
      this.setSwimming(true, controller);
    } else if (this.isSwimming && this.waterDepth < SWIM_EXIT_DEPTH) {
      this.setSwimming(false, controller);
    }
    if (!this.isSwimming) return;

    const baseSubmersion = moving
      ? SWIM_FEET_BELOW_SURFACE_SWIMMING
      : SWIM_FEET_BELOW_SURFACE_TREADING;
    this.headSubmerged = feet.y + PLAYER_MODEL_HEIGHT < surfaceY - 0.05;
    this.updateOxygen(delta);

    const availableDepth =
      bedY === null
        ? MAX_SWIM_DIVE_DEPTH
        : Math.max(0, surfaceY - bedY - SWIM_BED_CLEARANCE - baseSubmersion);
    const maxDepth = Math.min(MAX_SWIM_DIVE_DEPTH, availableDepth);
    this.updateDiveDepth(delta, maxDepth, diveHeld, surfaceHeld);

    controller.setSwimTarget(surfaceY - baseSubmersion - this.diveDepth);
    this.setUnderwaterLighting(this.headSubmerged);
    this.publish({
      oxygenSeconds: this.oxygenSeconds,
      maxOxygenSeconds: MAX_OXYGEN_SECONDS,
      depth: Math.max(0, surfaceY - feet.y),
      headSubmerged: this.headSubmerged,
      emergencyAscent: this.emergencyAscent,
    });
  }

  /** Re-samples the liquid surface after moving, or every few frames. */
  private sampleSurface(feet: THREE.Vector3) {
    const moved =
      !Number.isFinite(this.sampleX) ||
      Math.hypot(feet.x - this.sampleX, feet.z - this.sampleZ) > 0.15;
    this.sampleCountdown -= 1;
    if (moved || this.sampleCountdown <= 0) {
      this.surfaceY = this.liquids.getSurfaceY(feet.x, feet.z);
      this.sampleX = feet.x;
      this.sampleZ = feet.z;
      this.sampleCountdown = 8;
    }
  }

  private updateOxygen(delta: number) {
    if (this.headSubmerged) {
      this.oxygenSeconds = Math.max(
        0,
        this.oxygenSeconds - OXYGEN_DRAIN_PER_SECOND * delta,
      );
      if (this.oxygenSeconds <= 0) this.emergencyAscent = true;
    } else {
      this.oxygenSeconds = Math.min(
        MAX_OXYGEN_SECONDS,
        this.oxygenSeconds + OXYGEN_REFILL_PER_SECOND * delta,
      );
      if (this.oxygenSeconds > 1) this.emergencyAscent = false;
    }
  }

  private updateDiveDepth(
    delta: number,
    maxDepth: number,
    diveHeld: boolean,
    surfaceHeld: boolean,
  ) {
    if (this.emergencyAscent) {
      // Empty lungs override dive input and bring Dmitri back toward air.
      this.diveDepth = Math.max(0, this.diveDepth - SWIM_DIVE_SPEED * 1.6 * delta);
    } else {
      // Surfacing takes priority over diving.
      const verticalInput = surfaceHeld ? -1 : Number(diveHeld);
      this.diveDepth = THREE.MathUtils.clamp(
        this.diveDepth + verticalInput * SWIM_DIVE_SPEED * delta,
        0,
        maxDepth,
      );
    }
    this.diveDepth = Math.min(this.diveDepth, maxDepth);
  }

  private leaveWater(controller: PlayerPhysicsController | null) {
    this.waterDepth = 0;
    this.setSwimming(false, controller);
  }

  private setSwimming(swimming: boolean, controller: PlayerPhysicsController | null) {
    if (this.isSwimming === swimming) return;
    this.isSwimming = swimming;
    this.diveDepth = 0;
    this.oxygenSeconds = MAX_OXYGEN_SECONDS;
    this.emergencyAscent = false;
    if (!swimming) {
      this.headSubmerged = false;
      controller?.setSwimTarget(null);
      this.setUnderwaterLighting(false);
      this.publish(null);
    }
    if (import.meta.env.DEV) {
      debugLog(`[swim] ${swimming ? "Entered deep water" : "Left deep water"}.`);
    }
  }

  /** Only notifies the UI when something it displays has changed. */
  private publish(status: SwimStatus | null) {
    const signature = status
      ? `${Math.ceil(status.oxygenSeconds)}:${status.depth.toFixed(1)}:${status.headSubmerged ? 1 : 0}:${status.emergencyAscent ? 1 : 0}`
      : "inactive";
    if (signature === this.statusSignature) return;
    this.statusSignature = signature;
    this.onStatusChange(status);
  }
}
