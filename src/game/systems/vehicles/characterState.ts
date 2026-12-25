export type CharacterState =
  | "idle"
  | "walking"
  | "approachingVehicle"
  | "enteringVehicle"
  | "seated"
  | "driving"
  | "exitingVehicle";

export type VehicleMode = "onFoot" | "entering" | "driving" | "exiting";

const allowedTransitions: Record<CharacterState, CharacterState[]> = {
  idle: ["walking", "approachingVehicle"],
  walking: ["idle", "approachingVehicle"],
  approachingVehicle: ["enteringVehicle", "idle"],
  enteringVehicle: ["seated", "idle"],
  seated: ["driving", "exitingVehicle"],
  driving: ["exitingVehicle"],
  exitingVehicle: ["idle"],
};

export function transitionCharacterState(
  current: CharacterState,
  next: CharacterState,
): CharacterState {
  if (current === next) return current;
  if (!allowedTransitions[current].includes(next)) {
    throw new Error(`Invalid character state transition: ${current} -> ${next}.`);
  }
  return next;
}

export function isOnFoot(state: CharacterState) {
  return state === "idle" || state === "walking";
}

export function getVehicleMode(state: CharacterState): VehicleMode {
  switch (state) {
    case "approachingVehicle":
    case "enteringVehicle":
      return "entering";
    case "seated":
    case "driving":
      return "driving";
    case "exitingVehicle":
      return "exiting";
    default:
      return "onFoot";
  }
}

/** The player's current state; tells the UI when the vehicle mode changes. */
export class CharacterStateMachine {
  current: CharacterState = "idle";
  private publishedMode: VehicleMode = "onFoot";

  constructor(private readonly onModeChange: (mode: VehicleMode) => void) {}

  get onFoot() {
    return isOnFoot(this.current);
  }

  set(next: CharacterState) {
    this.current = transitionCharacterState(this.current, next);
    const mode = getVehicleMode(this.current);
    if (mode === this.publishedMode) return;
    this.publishedMode = mode;
    this.onModeChange(mode);
  }
}
