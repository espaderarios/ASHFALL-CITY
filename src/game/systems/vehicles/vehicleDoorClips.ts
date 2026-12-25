import * as THREE from "three";

/** Degrees from the closed pose below which the door counts as shut. */
const MOVING_ANGLE = THREE.MathUtils.degToRad(1);

/**
 * Some cars (matiz.glb) export one long "Scene" clip instead of separate door
 * actions. This cuts the front-left door's opening and closing out of it.
 */
export function splitDriverDoorClips(clips: THREE.AnimationClip[]) {
  const track = clips
    .flatMap((clip) => clip.tracks)
    .find((candidate) => /^door_?fl\.quaternion$/i.test(candidate.name));
  if (!track) return [];

  const rest = new THREE.Quaternion().fromArray(track.values);
  const pose = new THREE.Quaternion();
  const angles = Array.from(track.times, (_, i) =>
    rest.angleTo(pose.fromArray(track.values, i * 4)),
  );
  const widest = Math.max(...angles);
  if (widest < MOVING_ANGLE) return [];

  const isWide = (angle: number) => angle > widest - MOVING_ANGLE;
  const firstWide = angles.findIndex(isWide);
  const lastWide = angles.length - 1 - [...angles].reverse().findIndex(isWide);
  let openStart = firstWide;
  while (openStart > 0 && angles[openStart] > MOVING_ANGLE) openStart -= 1;
  let closeEnd = lastWide;
  while (closeEnd < angles.length - 1 && angles[closeEnd] > MOVING_ANGLE) closeEnd += 1;

  const cut = (name: string, from: number, to: number) => {
    const times = track.times.slice(from, to + 1).map((time) => time - track.times[from]);
    const values = track.values.slice(from * 4, (to + 1) * 4);
    return new THREE.AnimationClip(name, -1, [
      new THREE.QuaternionKeyframeTrack(track.name, times, values),
    ]);
  };

  return [
    cut("DOOR_Door_FL_Open_Door_FL_Controller", openStart, firstWide),
    cut("DOOR_Door_FL_Close_Door_FL_Controller", lastWide, closeEnd),
  ];
}
