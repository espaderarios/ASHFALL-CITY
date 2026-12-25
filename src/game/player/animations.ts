export type CharacterAnimation =
  | "Idle"
  | "Breathing Idle"
  | "Walking"
  | "Running"
  | "Jumping"
  | "Treading Water"
  | "Swimming"
  | "Opening Car"
  | "Exiting Car"
  | "Driving"
  | "Sitting"
  | "Stand Up";

export const REQUIRED_CHARACTER_ANIMATIONS: CharacterAnimation[] = [
  "Idle",
  "Walking",
  "Running",
  "Jumping",
];

/**
 * Register only actions used by the current prototype. Optional water and
 * vehicle clips are kept when they exist, but are not required for startup.
 * Unused cinematic / emote clips are ignored by the runtime mixer.
 */
export const ACTIVE_CHARACTER_ANIMATIONS = new Set<CharacterAnimation>([
  "Idle",
  "Walking",
  "Running",
  "Jumping",
  "Breathing Idle",
  "Treading Water",
  "Swimming",
  "Opening Car",
  "Exiting Car",
  "Driving",
]);

export const PLAYER_MODEL_HEIGHT = 2.1;
export const PLAYER_SPEED = 5.2;
export const PLAYER_RUN_SPEED = 8.2;
export const PLAYER_TURN_SPEED = 2.4;
