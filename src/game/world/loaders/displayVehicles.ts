import * as THREE from "three";
import { disposeObject } from "../../core/disposeObject";
import type { RuinedCityBuildingDefinition, DisplayVehicleSlot } from "../../buildings/ruined-city/types";
import { shouldCastEnvironmentShadow, shouldReceiveEnvironmentShadow } from "../../config";
import type { LoadContext } from "./loadContext";
import { debugLog } from "../../core/debugLog";

const toRadians = (value: number) => THREE.MathUtils.degToRad(value);

function normalizeNodeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findDisplayAnchor(
  root: THREE.Object3D,
  requestedName: string,
): THREE.Object3D | undefined {
  const exact = root.getObjectByName(requestedName);
  if (exact) return exact;

  const normalizedRequested = normalizeNodeName(requestedName);
  let match: THREE.Object3D | undefined;
  root.traverse((object) => {
    if (!match && object.name && normalizeNodeName(object.name) === normalizedRequested) {
      match = object;
    }
  });
  return match;
}

/**
 * Real glass transmission makes three.js draw the whole scene a second time
 * whenever it is on screen. Plain transparency looks close and costs far less.
 */
function replaceTransmission(mesh: THREE.Mesh) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of materials) {
    const glass = material as THREE.MeshPhysicalMaterial;
    if (!glass.transmission) continue;
    glass.transmission = 0;
    glass.transparent = true;
    glass.opacity = 0.35;
    glass.depthWrite = false;
    glass.needsUpdate = true;
  }
}

/** Turn around the vertical axis, read from whichever side axis lies flattest. */
function headingOf(rotation: THREE.Quaternion) {
  const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
  if (Math.hypot(axis.x, axis.z) > 0.5) return Math.atan2(-axis.z, axis.x);
  axis.set(0, 0, 1).applyQuaternion(rotation);
  return Math.atan2(axis.x, axis.z);
}

/** Puts a static showroom car on its named anchor inside a building. */
export function addDisplayVehicleSlot(
  context: LoadContext,
  buildingRoot: THREE.Object3D,
  anchorSearchRoot: THREE.Object3D,
  slot: DisplayVehicleSlot,
  definition: RuinedCityBuildingDefinition,
) {
  // Blender/GLTF exporters can alter punctuation in Empty names, so try an
  // exact match first and then a case/punctuation-insensitive match.
  const anchor = findDisplayAnchor(anchorSearchRoot, slot.anchorObjectName);
  if (!anchor) {
    const possibleAnchors: string[] = [];
    anchorSearchRoot.traverse((object) => {
      if (object.name && /car|slot|vehicle/i.test(object.name)) {
        possibleAnchors.push(object.name);
      }
    });
    console.warn(
      `[buildings] Missing showroom anchor "${slot.anchorObjectName}" in ${definition.displayName}. ` +
      `No car can be positioned for this slot. Named candidates in GLB: ${possibleAnchors.join(", ") || "(none)"}. ` +
      `Create/export an Empty named exactly "${slot.anchorObjectName}" in CarDealership.glb.`,
    );
    return;
  }

  buildingRoot.updateWorldMatrix(true, true);
  anchor.updateWorldMatrix(true, false);

  const inverseBuildingWorld = new THREE.Matrix4()
    .copy(buildingRoot.matrixWorld)
    .invert();
  const anchorLocalMatrix = new THREE.Matrix4().multiplyMatrices(
    inverseBuildingWorld,
    anchor.matrixWorld,
  );
  const anchorPosition = new THREE.Vector3();
  const anchorQuaternion = new THREE.Quaternion();
  const anchorScale = new THREE.Vector3();
  anchorLocalMatrix.decompose(anchorPosition, anchorQuaternion, anchorScale);

  // A marker can be a mesh, such as a floor plate. Its origin need not be on
  // the surface, so stand the car on the middle of its top face.
  if (anchor instanceof THREE.Mesh) {
    const plate = new THREE.Box3().setFromObject(anchor);
    if (!plate.isEmpty()) {
      plate.getCenter(anchorPosition).setY(plate.max.y);
      anchorPosition.applyMatrix4(inverseBuildingWorld);
    }
  }

  const slotRoot = new THREE.Group();
  slotRoot.name = `Visual_DisplayVehicleSlot_${slot.id}`;
  slotRoot.userData.displayVehicleSlot = {
    buildingId: definition.id,
    slotId: slot.id,
    label: slot.label,
    anchorObjectName: anchor.name,
  };
  slotRoot.position.copy(anchorPosition);
  // Cars stay level: take the marker's heading and ignore any tilt it was
  // exported with.
  slotRoot.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingOf(anchorQuaternion));
  // The slot sits inside the scaled city. Cancel that scale so the car keeps its
  // own size; `slot.scale` then adjusts it from there.
  const inheritedScale = buildingRoot.getWorldScale(new THREE.Vector3());
  slotRoot.scale.set(1 / inheritedScale.x, 1 / inheritedScale.y, 1 / inheritedScale.z);
  if (slot.positionOffset) {
    const { x, y, z } = slot.positionOffset;
    slotRoot.position.add(new THREE.Vector3(x, y, z).divide(inheritedScale));
  }

  if (slot.rotationOffsetDegrees) {
    const offset = slot.rotationOffsetDegrees;
    const offsetQuaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        toRadians(offset.x),
        toRadians(offset.y),
        toRadians(offset.z),
        "XYZ",
      ),
    );
    slotRoot.quaternion.multiply(offsetQuaternion);
  }

  slotRoot.visible = true;
  buildingRoot.add(slotRoot);
  buildingRoot.updateWorldMatrix(true, true);

  if (import.meta.env.DEV && definition.showDisplaySlotHelpers) {
    const axes = new THREE.AxesHelper(1.25);
    axes.name = `DEBUG_${slotRoot.name}`;
    slotRoot.add(axes);
  }

  if (!slot.asset) {
    debugLog(
      `[buildings] Showroom slot "${slot.label}" has an anchor but no vehicle asset configured.`,
    );
    return;
  }

  const candidateAssets = [...new Set([slot.asset, ...(slot.assetFallbacks ?? [])])];
  const tryLoadAsset = (assetIndex: number) => {
    const assetPath = candidateAssets[assetIndex];
    if (!assetPath) {
      console.error(
        `[buildings] All GLB paths failed for showroom slot "${slot.label}": ${candidateAssets.join(", ")}. ` +
        `Check exact object keys in public/assets or your R2 bucket.`,
      );
      return;
    }

    debugLog(
      `[buildings] Loading showroom car "${slot.label}" from ${assetPath}.`,
    );
    context.gltfLoader.load(
      assetPath,
      (gltf) => {
        if (context.isDisposed() || !anchorSearchRoot.parent || !slotRoot.parent) {
          disposeObject(gltf.scene);
          return;
        }

        const displayVehicle = gltf.scene;
        displayVehicle.name = `DisplayVehicle_${slot.id}`;
        displayVehicle.userData.dealershipVehicleId = `${definition.id}:${slot.id}`;
        displayVehicle.userData.driveForwardAxis = slot.driveForwardAxis ?? "-X";
        displayVehicle.visible = true;
        displayVehicle.scale.setScalar(Math.max(0.001, slot.scale));
        displayVehicle.updateMatrixWorld(true);

        // Align the model's actual lowest point to the anchor's local floor.
        // This handles GLBs whose origin is at the chassis or model center.
        const carBounds = new THREE.Box3().setFromObject(displayVehicle);
        if (!carBounds.isEmpty() && Number.isFinite(carBounds.min.y)) {
          // Models are often off-centre from their own origin.
          const center = carBounds.getCenter(new THREE.Vector3());
          displayVehicle.position.x -= center.x;
          displayVehicle.position.y -= carBounds.min.y;
          displayVehicle.position.z -= center.z;
        }

        displayVehicle.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const bounds = new THREE.Box3().setFromObject(object);
          const size = bounds.getSize(new THREE.Vector3());
          object.visible = true;
          object.castShadow = shouldCastEnvironmentShadow(size);
          object.receiveShadow = shouldReceiveEnvironmentShadow(size);
          object.userData.isShowroomDisplayVehicle = true;
          replaceTransmission(object);
        });

        slotRoot.add(displayVehicle);
        slotRoot.visible = true;
        displayVehicle.visible = true;
        slotRoot.updateWorldMatrix(true, true);
        context.addShowroomVehicle(displayVehicle, `${definition.id}:${slot.id}`, gltf.animations ?? []);

        const finalBounds = new THREE.Box3().setFromObject(displayVehicle);
        const finalSize = finalBounds.getSize(new THREE.Vector3());
        let meshCount = 0;
        displayVehicle.traverse((object) => {
          if (object instanceof THREE.Mesh) meshCount += 1;
        });
        debugLog(
          `[buildings] SHOWROOM CAR VISIBLE: "${slot.label}" loaded from ${assetPath}.`,
          {
            anchor: anchor.name,
            position: displayVehicle.getWorldPosition(new THREE.Vector3()).toArray(),
            size: finalSize.toArray(),
            meshCount,
          },
        );
        // Do not distance-stream these three showroom props. They are a tiny,
        // fixed set and should remain visible whenever the dealership is loaded.
      },
      undefined,
      (error) => {
        console.error(
          `[buildings] Failed to load showroom car "${slot.label}" from ${assetPath}.`,
          error,
        );
        if (!context.isDisposed() && anchorSearchRoot.parent && assetIndex + 1 < candidateAssets.length) {
          console.warn(
            `[buildings] Trying fallback GLB for "${slot.label}": ${candidateAssets[assetIndex + 1]}`,
          );
          tryLoadAsset(assetIndex + 1);
        } else if (!context.isDisposed() && anchorSearchRoot.parent) {
          console.error(
            `[buildings] No working GLB found for "${slot.label}". Verify the exact vehicle filename and upload path.`,
          );
        }
      },
    );
  };

  tryLoadAsset(0);
}