import * as THREE from "three";
import type { CharacterAnimation } from "./animations";
import { debugLog } from "../core/debugLog";

/** How Dmitri's skeleton sits inside the player rig, measured once at load. */
export interface HipsSpace {
  /** Converts Hips.position values into player-rig space. */
  parentToRig: THREE.Matrix4;
  bindPosition: THREE.Vector3;
  /** Hips heading in the seated pose. In-place clips are turned to face it. */
  referenceYaw: number;
}

/**
 * The travel and turning that was taken out of a clip, sampled over its
 * duration. The vehicle transition applies it to the player rig instead.
 */
export interface RootMotion {
  duration: number;
  /** Horizontal hips travel in rig space, relative to the in-place position. */
  travel(time: number, target: THREE.Vector3): THREE.Vector3;
  /** Heading change in radians, relative to the seated pose. */
  turn(time: number): number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Heading of the hips in rig space; 0 means facing -Z, like the rig itself. */
export function hipsYaw(rotation: THREE.Quaternion, parentToRig: THREE.Matrix4) {
  const parentRotation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().extractRotation(parentToRig),
  );
  // The model is turned 180 degrees inside the rig, so hips +Z is rig forward.
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(
    parentRotation.multiply(rotation),
  );
  return Math.atan2(-forward.x, -forward.z);
}

function findHipsTrack(clip: THREE.AnimationClip, property: "position" | "quaternion") {
  return clip.tracks.find((track) => {
    const name = track.name.toLowerCase();
    return name.includes("hips") && name.endsWith(`.${property}`);
  });
}

/** Linear lookup into evenly or unevenly spaced samples of `size` numbers. */
function sampleAt(times: ArrayLike<number>, values: number[], size: number, time: number) {
  let next = 0;
  while (next < times.length - 1 && times[next] < time) next += 1;
  const previous = Math.max(0, next - 1);
  const span = times[next] - times[previous];
  const alpha = span > 0 ? THREE.MathUtils.clamp((time - times[previous]) / span, 0, 1) : 0;
  return Array.from({ length: size }, (_, axis) =>
    THREE.MathUtils.lerp(values[previous * size + axis], values[next * size + axis], alpha),
  );
}

/**
 * Splits a vehicle clip into an in-place pose and its root motion.
 *
 * Horizontal Hips travel is removed; the Hips height is left alone, so the
 * crouching and sitting stay. "Horizontal" is measured in rig space because
 * Dmitri's armature is Z-up: the local axes do not match the world axes.
 * With `extractTurn`, the hips heading is removed too.
 */
export function makeInPlaceVehicleClip(
  clip: THREE.AnimationClip,
  hips: HipsSpace,
  extractTurn: boolean,
): { clip: THREE.AnimationClip; rootMotion: RootMotion | null } {
  const positionTrack = findHipsTrack(clip, "position");
  const rotationTrack = findHipsTrack(clip, "quaternion");
  if (!positionTrack || !rotationTrack) {
    console.warn(
      `[vehicle] "${clip.name}" has no Hips position/rotation tracks; ` +
        `it will play without root motion.`,
    );
    return { clip, rootMotion: null };
  }

  const rigToParent = hips.parentToRig.clone().invert();
  const reference = hips.bindPosition.clone().applyMatrix4(hips.parentToRig);
  const point = new THREE.Vector3();

  const positions = Float32Array.from(positionTrack.values);
  const travel: number[] = [];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    point.fromArray(positions, i).applyMatrix4(hips.parentToRig);
    travel.push(point.x - reference.x, 0, point.z - reference.z);
    point.x = reference.x;
    point.z = reference.z;
    point.applyMatrix4(rigToParent).toArray(positions, i);
  }

  const rotations = Float32Array.from(rotationTrack.values);
  const turns: number[] = [];
  if (extractTurn) {
    const parentRotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().extractRotation(hips.parentToRig),
    );
    const parentInverse = parentRotation.clone().invert();
    const rotation = new THREE.Quaternion();
    const unturn = new THREE.Quaternion();
    let last = 0;
    for (let i = 0; i + 3 < rotations.length; i += 4) {
      rotation.fromArray(rotations, i);
      let turn = hipsYaw(rotation, hips.parentToRig) - hips.referenceYaw;
      // Keep the angle continuous so it can be interpolated.
      turn = last + Math.atan2(Math.sin(turn - last), Math.cos(turn - last));
      last = turn;
      turns.push(turn);
      unturn.setFromAxisAngle(UP, -turn);
      rotation
        .premultiply(parentRotation)
        .premultiply(unturn)
        .premultiply(parentInverse)
        .toArray(rotations, i);
    }
  }

  const tracks = clip.tracks.map((track) => {
    if (track === positionTrack) {
      return new THREE.VectorKeyframeTrack(track.name, track.times, positions);
    }
    if (track === rotationTrack) {
      return new THREE.QuaternionKeyframeTrack(track.name, track.times, rotations);
    }
    return track;
  });

  const rootMotion: RootMotion = {
    duration: clip.duration,
    travel: (time, target) =>
      target.fromArray(sampleAt(positionTrack.times, travel, 3, time)),
    turn: (time) =>
      turns.length ? sampleAt(rotationTrack.times, turns, 1, time)[0] : 0,
  };

  debugLog(`[vehicle] Made "${clip.name}" in-place.`);
  return {
    clip: new THREE.AnimationClip(clip.name, clip.duration, tracks),
    rootMotion,
  };
}

/**
 * Blender/GLTF exports can add namespaces or numeric suffixes to action names
 * (for example, "Armature|Walking" or "Walking.001"). Resolve those names
 * once when Dmitri loads so gameplay never depends on the character's world
 * position or on an exact exporter-specific clip spelling.
 */
const CHARACTER_ANIMATION_ALIASES: Record<CharacterAnimation, string[]> = {
  Idle: ["idle", "idleloop", "standingidle"],
  "Breathing Idle": ["breathingidle", "breathing", "breathingidleloop"],
  Walking: ["walking", "walk", "walkcycle"],
  Running: ["running", "run", "runcycle", "sprinting"],
  Jumping: ["jumping", "jump"],
  "Treading Water": ["treadingwater", "treadwater", "treadingwateridle"],
  Swimming: ["swimming", "swim", "swimcycle"],
  "Opening Car": [
    "openingcar",
    "opencar",
    "enteringcar",
    "entercar",
    "entervehicle",
    "carentry",
  ],
  "Exiting Car": [
    "exitingcar",
    "exitcar",
    "leavingcar",
    "gettingoutofcar",
    "exitvehicle",
    "carexit",
  ],
  Driving: ["driving", "drive", "drivingidle", "caridle"],
  Sitting: ["sitting", "sit"],
  "Stand Up": ["standup", "standingup", "getup", "gettingup", "rise"],
};

const CHARACTER_ANIMATION_LOOKUP = new Map<string, CharacterAnimation>();
for (const [canonicalName, aliases] of Object.entries(
  CHARACTER_ANIMATION_ALIASES,
) as [CharacterAnimation, string[]][]) {
  CHARACTER_ANIMATION_LOOKUP.set(
    canonicalName.toLowerCase().replace(/[^a-z0-9]/g, ""),
    canonicalName,
  );
  for (const alias of aliases) {
    CHARACTER_ANIMATION_LOOKUP.set(
      alias.toLowerCase().replace(/[^a-z0-9]/g, ""),
      canonicalName,
    );
  }
}

export function normalizeAnimationClipName(name: string): string {
  return name
    .trim()
    .replace(/[._ -]\d+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function resolveCharacterAnimationName(
  clipName: string,
): CharacterAnimation | null {
  // Try the final namespace segment first (e.g. Armature|Walking), then the
  // complete clip name for exporters that prefix rather than namespace names.
  const segments = clipName.split(/[|:/\\]/).reverse();
  const candidates = [
    ...segments.map(normalizeAnimationClipName),
    normalizeAnimationClipName(clipName),
  ];

  for (const candidate of candidates) {
    const resolved = CHARACTER_ANIMATION_LOOKUP.get(candidate);
    if (resolved) return resolved;
  }
  return null;
}
