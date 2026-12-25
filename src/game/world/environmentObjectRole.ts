import type { Object3D } from "three";

export type EnvironmentObjectRole =
  | "solid"
  | "visual"
  | "collision"
  | "trigger"
  | "automatic";

const SOLID_TOKENS = new Set([
  "solid",
  "solids",
]);

const COLLISION_TOKENS = new Set([
  "collision",
  "collider",
  "colliders",
  "col",
  "ucx",
  "hitbox",
  "physics",
]);

const VISUAL_TOKENS = new Set([
  "visual",
  "visuals",
  "render",
  "rendering",
]);

const TRIGGER_TOKENS = new Set([
  "sensor",
  "sensors",
  "trigger",
  "triggers",
]);

const WALKABLE_SURFACE_TOKENS = new Set([
  "asphalt",
  "deck",
  "driveable",
  "floor",
  "ground",
  "patio",
  "pavement",
  "porch",
  "road",
  "sidewalk",
  "stair",
  "stairs",
  "staircase",
  "step",
  "steps",
  "terrain",
  "terrace",
  "walkable",
  "walkway",
]);

const STAIR_TOKENS = new Set([
  "stair",
  "stairs",
  "staircase",
  "step",
  "steps",
]);

/** Splits "RoadBlock_01" into ["road", "block", "01"]. */
export function getNameTokens(name: string) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function isEnvironmentWalkableSurface(object: Object3D) {
  for (let current: Object3D | null = object; current; current = current.parent) {
    // Set by the loader for large surfaces whose names do not say "ground".
    if (current.userData.isTerrain) return true;
    const tokens = getNameTokens(current.name);
    if (tokens.some((token) => WALKABLE_SURFACE_TOKENS.has(token))) return true;
  }

  return false;
}

export function isEnvironmentStairSurface(object: Object3D) {
  for (let current: Object3D | null = object; current; current = current.parent) {
    const tokens = getNameTokens(current.name);
    if (tokens.some((token) => STAIR_TOKENS.has(token))) return true;
  }

  return false;
}

export function getEnvironmentObjectRole(
  object: Object3D,
): EnvironmentObjectRole {
  for (let current: Object3D | null = object; current; current = current.parent) {
    const tokens = getNameTokens(current.name);
    if (tokens.some((token) => COLLISION_TOKENS.has(token))) return "collision";
    if (tokens.some((token) => SOLID_TOKENS.has(token))) return "solid";
    if (tokens.some((token) => VISUAL_TOKENS.has(token))) return "visual";
    if (tokens.some((token) => TRIGGER_TOKENS.has(token))) return "trigger";
  }

  return "automatic";
}
