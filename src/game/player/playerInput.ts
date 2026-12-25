export interface PlayerInputActions {
  /** False while the scene is still loading. */
  isReady(): boolean;
  isOnFoot(): boolean;
  isDriving(): boolean;
  isSwimming(): boolean;
  cycleCameraView(): void;
  adjustCameraSensitivity(direction: -1 | 1): void;
  dismiss(): void;
  interact(): void;
  togglePhysicsDebug(): void;
}

const GAME_KEYS = new Set([
  "w", "a", "s", "d",
  "arrowup", "arrowdown", "arrowleft", "arrowright",
  "e", "escape", "c", "[", "]",
]);

// X dives as well as Ctrl: browsers reserve Ctrl+W (close tab) and pages cannot
// block it, so Ctrl cannot be combined with W to dive forward.
const DIVE_CODES = new Set(["KeyX", "ControlLeft", "ControlRight"]);

/** Keyboard state for the game. Listens on `window` until disposed. */
export function createPlayerInput(actions: PlayerInputActions) {
  const keys = new Set<string>();
  // Swim modifiers are held independently from movement keys.
  let diveHeld = false;
  let surfaceHeld = false;
  let jumpRequested = false;

  const held = (...names: string[]) => names.some((name) => keys.has(name));

  const onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();

    // SPACE: surface while swimming; jump on land. It never starts a dive.
    if (event.code === "Space") {
      event.preventDefault();
      if (!actions.isReady() || !actions.isOnFoot()) return;
      if (actions.isSwimming()) surfaceHeld = true;
      else if (!event.repeat) jumpRequested = true;
      return;
    }

    if (DIVE_CODES.has(event.code)) {
      event.preventDefault();
      if (actions.isReady() && actions.isOnFoot()) diveHeld = true;
      return;
    }

    if (event.metaKey || event.altKey || (event.ctrlKey && !actions.isSwimming())) {
      keys.clear();
      return;
    }

    if (GAME_KEYS.has(key) || event.code === "F3") event.preventDefault();
    if (!actions.isReady()) return;

    if (key === "c") {
      if (!event.repeat) actions.cycleCameraView();
    } else if (key === "[") {
      if (!event.repeat) actions.adjustCameraSensitivity(-1);
    } else if (key === "]") {
      if (!event.repeat) actions.adjustCameraSensitivity(1);
    } else if (key === "escape") {
      actions.dismiss();
    } else if (key === "e") {
      if (!event.repeat) actions.interact();
    } else if (event.code === "F3" && import.meta.env.DEV && !event.repeat) {
      actions.togglePhysicsDebug();
    } else if (actions.isOnFoot() || actions.isDriving()) {
      keys.add(key);
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    keys.delete(event.key.toLowerCase());
    if (event.code === "Space") surfaceHeld = false;
    if (DIVE_CODES.has(event.code)) diveHeld = false;
  };

  const onBlur = () => {
    keys.clear();
    diveHeld = false;
    surfaceHeld = false;
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  return {
    /** +1 forward, -1 backward. */
    get moveAxis() {
      return Number(held("w", "arrowup")) - Number(held("s", "arrowdown"));
    },
    /** +1 left, -1 right. A/D always rotate; they never strafe. */
    get turnAxis() {
      return Number(held("a", "arrowleft")) - Number(held("d", "arrowright"));
    },
    get runHeld() {
      return keys.has("shift");
    },
    get diveHeld() {
      return diveHeld;
    },
    get surfaceHeld() {
      return surfaceHeld;
    },
    /** Returns a pending jump press once. */
    consumeJump() {
      const requested = jumpRequested;
      jumpRequested = false;
      return requested;
    },
    clearMovement() {
      keys.clear();
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    },
  };
}

export type PlayerInput = ReturnType<typeof createPlayerInput>;
