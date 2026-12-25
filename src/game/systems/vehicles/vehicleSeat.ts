import * as THREE from "three";

/**
 * Parents the character to the seat anchor. The anchor marks where the hips
 * go, so the character root (at his feet) sits `hipsHeight` metres below it.
 */
export function attachCharacterToSeat(
  characterRoot: THREE.Object3D,
  seatAnchor: THREE.Object3D,
  hipsHeight: number,
) {
  seatAnchor.updateWorldMatrix(true, false);
  seatAnchor.add(characterRoot);
  characterRoot.quaternion.identity();
  // Cancel the car's scale so the driver keeps his own size.
  const seatScale = seatAnchor.getWorldScale(new THREE.Vector3());
  characterRoot.position.set(0, -hipsHeight / seatScale.y, 0);
  characterRoot.scale.set(1 / seatScale.x, 1 / seatScale.y, 1 / seatScale.z);
  characterRoot.updateMatrix();
  characterRoot.updateMatrixWorld(true);
}
