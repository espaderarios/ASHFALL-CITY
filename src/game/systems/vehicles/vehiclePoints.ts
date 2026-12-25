import * as THREE from "three";

export interface VehiclePoints {
  driverEntry: THREE.Object3D;
  driverSeat: THREE.Object3D;
  driverExit: THREE.Object3D;
}

const DRIVER_SEAT_REARWARD_OFFSET = 0.18;

type DriveForwardAxis = "-X" | "+X" | "-Z" | "+Z";

function findAnchor(root: THREE.Object3D, names: string[]) {
  for (const name of names) {
    const anchor = root.getObjectByName(name);
    if (anchor) {
      if (anchor instanceof THREE.Mesh) {
        throw new Error(`Vehicle anchor "${name}" must be an Empty/helper, not a mesh.`);
      }
      return anchor;
    }
  }
  return null;
}

/** Build a bounding box in the vehicle root's local coordinates. */
function getRootLocalBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateWorldMatrix(true, true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const bounds = new THREE.Box3();

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) return;

    const meshToRoot = new THREE.Matrix4().multiplyMatrices(
      inverseRoot,
      object.matrixWorld,
    );
    bounds.union(geometry.boundingBox.clone().applyMatrix4(meshToRoot));
  });

  return bounds;
}

function axisVectors(axis: DriveForwardAxis) {
  // The three configured GLB car models face local -Z after Blender +Y export.
  // Driver's side is the vehicle's local left side for a left-hand-drive car.
  switch (axis) {
    case "-X": return { forward: new THREE.Vector3(-1, 0, 0), side: new THREE.Vector3(0, 0, 1) };
    case "+X": return { forward: new THREE.Vector3(1, 0, 0), side: new THREE.Vector3(0, 0, -1) };
    case "+Z": return { forward: new THREE.Vector3(0, 0, 1), side: new THREE.Vector3(1, 0, 0) };
    case "-Z":
    default: return { forward: new THREE.Vector3(0, 0, -1), side: new THREE.Vector3(-1, 0, 0) };
  }
}

function makeLocalAnchor(root: THREE.Object3D, name: string, position: THREE.Vector3) {
  const anchor = new THREE.Object3D();
  anchor.name = name;
  anchor.position.copy(position);
  root.add(anchor);
  return anchor;
}

/**
 * Reads authored driver helpers when present. If a vehicle GLB does not contain
 * helpers, creates practical runtime anchors from its mesh bounds so a newly
 * purchased showroom car can still be entered and driven without re-exporting
 * the asset. Authored helpers remain preferred for precise seating.
 */
export function getVehiclePoints(root: THREE.Object3D): VehiclePoints {
  root.updateWorldMatrix(true, true);

  const bounds = getRootLocalBounds(root);
  if (bounds.isEmpty()) {
    throw new Error("Vehicle has no measurable mesh bounds; cannot create driver positions.");
  }

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const axis = (root.userData.driveForwardAxis as DriveForwardAxis | undefined) ?? "-X";
  const { forward, side } = axisVectors(axis);
  const length = axis === "-X" || axis === "+X" ? size.x : size.z;
  const width = axis === "-X" || axis === "+X" ? size.z : size.x;
  const height = Math.max(size.y, 0.1);

  const fallbackSeatPosition = center.clone()
    .addScaledVector(forward, length * 0.12)
    .addScaledVector(side, width * 0.2);
  fallbackSeatPosition.y = bounds.min.y + height * 0.30;

  const fallbackExitPosition = center.clone()
    .addScaledVector(side, width * 0.5 + Math.max(0.25, width * 0.12));
  fallbackExitPosition.y = bounds.min.y + 0.03;

  const fallbackEntryPosition = fallbackExitPosition.clone()
    .addScaledVector(side, Math.max(0.35, width * 0.18));
  fallbackEntryPosition.y = bounds.min.y + 0.03;

  let authoredDriverSeat = findAnchor(root, ["DriverSeat", "Seat_Driver"]);
  const seatWasGenerated = !authoredDriverSeat;
  if (!authoredDriverSeat) {
    authoredDriverSeat = makeLocalAnchor(root, "DriverSeat_Runtime", fallbackSeatPosition);
    console.warn(`[vehicle] ${root.name} has no DriverSeat helper; generated a seat position from model bounds.`);
  }

  let driverExit = findAnchor(root, ["DriverExit", "Exit_Driver"]);
  if (!driverExit) {
    driverExit = makeLocalAnchor(root, "DriverExit_Runtime", fallbackExitPosition);
    console.warn(`[vehicle] ${root.name} has no DriverExit helper; generated a driver-side exit position from model bounds.`);
  }

  const authoredSeatWorldPosition = authoredDriverSeat.getWorldPosition(new THREE.Vector3());
  const driverSeat = new THREE.Object3D();
  driverSeat.name = "DriverSeat_Runtime_Resolved";
  driverSeat.position.copy(root.worldToLocal(authoredSeatWorldPosition));
  // A seat placed in the GLB is used where it is. Only a generated one is nudged back.
  if (seatWasGenerated) {
    driverSeat.position.addScaledVector(forward, -DRIVER_SEAT_REARWARD_OFFSET);
  }
  const rootWorldQuaternion = root.getWorldQuaternion(new THREE.Quaternion());
  const authoredSeatWorldQuaternion = authoredDriverSeat.getWorldQuaternion(new THREE.Quaternion());
  driverSeat.quaternion
    .copy(rootWorldQuaternion.invert())
    .multiply(authoredSeatWorldQuaternion);
  // A generated seat has no authored heading: face the driver down the road.
  if (seatWasGenerated) {
    driverSeat.quaternion.setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.atan2(-forward.x, -forward.z),
    );
  }
  root.add(driverSeat);

  let driverEntry = findAnchor(root, ["DriverEntry", "Entry_Driver"]);
  if (!driverEntry) {
    driverEntry = makeLocalAnchor(root, "DriverEntry_Runtime", fallbackEntryPosition);
    console.warn(`[vehicle] ${root.name} has no DriverEntry helper; generated an approach target from model bounds.`);
  }

  return { driverEntry, driverSeat, driverExit };
}