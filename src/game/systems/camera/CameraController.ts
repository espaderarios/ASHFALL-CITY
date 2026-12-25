import * as THREE from "three";

export type CameraViewMode =
  | "third-person"
  | "over-shoulder"
  | "first-person";

const CAMERA_VIEWS: CameraViewMode[] = [
  "third-person",
  "over-shoulder",
  "first-person",
];
const CAMERA_DISTANCE: Record<CameraViewMode, number> = {
  "third-person": 8.5,
  "over-shoulder": 5.2,
  "first-person": 0.1,
};
const CAMERA_COLLISION_RADIUS = 0.2;
const CAMERA_COLLISION_CLEARANCE = 0.12;
const CAMERA_MIN_SAFE_DISTANCE = 0.8;
const collisionRaycastMaterial = new THREE.MeshBasicMaterial({
  side: THREE.DoubleSide,
});

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export class CameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly focus = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly desiredPosition = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly right = new THREE.Vector3();
  private readonly collisionUp = new THREE.Vector3();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly targetFocus = new THREE.Vector3();
  private readonly basePosition = new THREE.Vector3();
  private readonly baseDirection = new THREE.Vector3();
  private readonly baseRight = new THREE.Vector3();
  private readonly baseUp = new THREE.Vector3();
  private readonly candidatePosition = new THREE.Vector3();
  private readonly collisionFallbacks = [
    [1, 0, false],
    [-1, 0, false],
    [0, 0.8, false],
    [0.8, 0.6, false],
    [-0.8, 0.6, false],
    [0, 0, true],
  ] as const;
  private readonly collisionOffsets = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  private collisionMeshes: THREE.Object3D[] = [];
  private viewIndex = 0;
  private orbitYaw = 0;
  private pitch = 0.36;
  private firstPersonPitch = 0;
  private distance = CAMERA_DISTANCE["third-person"];
  private sensitivity = 0.005;
  private followYaw = 0;
  private focusInitialized = false;
  private pointerId: number | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private controlsEnabled = true;
  private snapPositionNextUpdate = false;

  constructor(camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement) {
    this.camera = camera;
    this.canvas = canvas;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);
  }

  setCollisionMeshes(meshes: THREE.Object3D[]) {
    this.collisionMeshes = meshes;
  }

  cycleView() {
    this.viewIndex = (this.viewIndex + 1) % CAMERA_VIEWS.length;
    this.distance = CAMERA_DISTANCE[this.getViewMode()];
    this.snapPositionNextUpdate = true;
  }

  setViewMode(view: CameraViewMode) {
    this.viewIndex = CAMERA_VIEWS.indexOf(view);
    this.distance = CAMERA_DISTANCE[view];
    this.snapPositionNextUpdate = true;
  }

  setControlsEnabled(enabled: boolean) {
    this.controlsEnabled = enabled;
    if (!enabled) this.cancelOrbit();
  }

  snapPositionOnNextUpdate() {
    this.snapPositionNextUpdate = true;
  }

  adjustSensitivity(direction: -1 | 1) {
    this.sensitivity = clamp(
      this.sensitivity * (direction > 0 ? 1.2 : 1 / 1.2),
      0.0015,
      0.02,
    );
  }

  update(
    followPosition: THREE.Vector3,
    followRotation: number,
    delta: number,
    isVehicle = false,
    firstPersonAnchor?: THREE.Object3D,
  ) {
    const view = this.getViewMode();
    const isFirstPerson = view === "first-person";
    const lookHeight = view === "over-shoulder" ? 1.4 : 1.1;
    if (isFirstPerson && isVehicle && firstPersonAnchor) {
      firstPersonAnchor.getWorldPosition(this.targetFocus);
    } else {
      this.targetFocus.copy(followPosition);
      this.targetFocus.y += isFirstPerson ? 1.62 : lookHeight;
    }
    const shouldSnap = this.snapPositionNextUpdate || !this.focusInitialized;
    const targetFollowYaw = followRotation;
    if (shouldSnap) {
      this.focus.copy(this.targetFocus);
      this.followYaw = targetFollowYaw;
      this.focusInitialized = true;
    } else {
      this.focus.lerp(this.targetFocus, 1 - Math.exp(-12 * delta));
      const yawDifference = Math.atan2(
        Math.sin(targetFollowYaw - this.followYaw),
        Math.cos(targetFollowYaw - this.followYaw),
      );
      this.followYaw += yawDifference * (1 - Math.exp(-8 * delta));
    }

    if (isFirstPerson) {
      this.offset
        .set(isVehicle ? 0 : 0.12, 0, isVehicle ? 0.12 : 0)
        .applyAxisAngle(this.up, this.followYaw);
      this.desiredPosition.copy(this.focus).add(this.offset);
      const yaw = this.followYaw + this.orbitYaw;
      this.forward.set(
        -Math.sin(yaw) * Math.cos(this.firstPersonPitch),
        Math.sin(this.firstPersonPitch),
        -Math.cos(yaw) * Math.cos(this.firstPersonPitch),
      );
    } else {
      const orbitCosPitch = Math.cos(this.pitch);
      const sideOffset = view === "over-shoulder" ? 0.55 : 0;
      this.offset
        .set(
          Math.sin(this.orbitYaw) * orbitCosPitch * this.distance + sideOffset,
          Math.sin(this.pitch) * this.distance,
          Math.cos(this.orbitYaw) * orbitCosPitch * this.distance,
        )
        .applyAxisAngle(this.up, this.followYaw);
      this.desiredPosition.copy(this.focus).add(this.offset);
    }

    const isObstructed =
      !isFirstPerson &&
      this.resolveCameraCollision(this.focus, this.desiredPosition);
    if (shouldSnap) {
      this.camera.position.copy(this.desiredPosition);
      this.snapPositionNextUpdate = false;
    } else if (isObstructed) {
      this.camera.position.copy(this.desiredPosition);
    } else {
      this.camera.position.lerp(
        this.desiredPosition,
        1 - Math.exp(-5 * delta),
      );
    }
    if (!isFirstPerson) {
      this.resolveCameraCollision(this.focus, this.camera.position);
    }
    const desiredFov = isFirstPerson ? 70 : 54;
    if (this.camera.fov !== desiredFov) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    }
    if (isFirstPerson) {
      this.lookTarget.copy(this.camera.position).addScaledVector(
        this.forward,
        12,
      );
    } else {
      this.lookTarget.copy(this.focus);
    }
    this.camera.lookAt(this.lookTarget);
  }

  dispose() {
    this.cancelOrbit();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
  }

  private getViewMode() {
    return CAMERA_VIEWS[this.viewIndex];
  }

  isFirstPerson() {
    return this.getViewMode() === "first-person";
  }

  private resolveCameraCollision(
    focus: THREE.Vector3,
    desiredPosition: THREE.Vector3,
  ) {
    const distance = desiredPosition.distanceTo(focus);
    if (distance === 0 || this.collisionMeshes.length === 0) return false;

    this.basePosition.copy(desiredPosition);
    this.baseDirection.subVectors(this.basePosition, focus).normalize();
    const safeDistance = this.getSafeDistance(focus, this.basePosition);
    if (safeDistance >= CAMERA_MIN_SAFE_DISTANCE) {
      if (safeDistance < distance) {
        desiredPosition
          .copy(focus)
          .addScaledVector(this.direction, safeDistance);
        return true;
      }
      return false;
    }

    this.baseRight.crossVectors(this.baseDirection, this.up);
    if (this.baseRight.lengthSq() < 0.0001) {
      this.baseRight.set(1, 0, 0);
    } else {
      this.baseRight.normalize();
    }
    this.baseUp.crossVectors(this.baseRight, this.baseDirection).normalize();
    for (const [horizontal, vertical, reverse] of this.collisionFallbacks) {
      this.candidatePosition.copy(this.basePosition);
      if (reverse) {
        this.candidatePosition
          .copy(focus)
          .addScaledVector(this.baseDirection, -distance);
      }
      this.candidatePosition
        .addScaledVector(this.baseRight, horizontal)
        .addScaledVector(this.baseUp, vertical);
      const candidateDistance = this.candidatePosition.distanceTo(focus);
      const candidateSafeDistance = this.getSafeDistance(
        focus,
        this.candidatePosition,
      );
      if (candidateSafeDistance < CAMERA_MIN_SAFE_DISTANCE) continue;

      if (candidateSafeDistance < candidateDistance) {
        this.candidatePosition
          .copy(focus)
          .addScaledVector(this.direction, candidateSafeDistance);
      }
      desiredPosition.copy(this.candidatePosition);
      return true;
    }

    desiredPosition
      .copy(focus)
      .addScaledVector(this.baseDirection, CAMERA_MIN_SAFE_DISTANCE);
    return true;
  }

  private getSafeDistance(
    focus: THREE.Vector3,
    desiredPosition: THREE.Vector3,
  ) {
    this.direction.subVectors(desiredPosition, focus);
    const distance = this.direction.length();
    if (distance === 0 || this.collisionMeshes.length === 0) return distance;

    this.direction.divideScalar(distance);
    this.right.crossVectors(this.direction, this.up);
    if (this.right.lengthSq() < 0.0001) {
      this.right.set(1, 0, 0);
    } else {
      this.right.normalize();
    }
    this.collisionUp.crossVectors(this.right, this.direction).normalize();

    let safeDistance = distance;
    for (const [horizontal, vertical] of this.collisionOffsets) {
      this.rayOrigin
        .copy(focus)
        .addScaledVector(this.right, horizontal * CAMERA_COLLISION_RADIUS)
        .addScaledVector(this.collisionUp, vertical * CAMERA_COLLISION_RADIUS);
      this.raycaster.set(this.rayOrigin, this.direction);
      this.raycaster.near = 0;
      this.raycaster.far = safeDistance;
      for (const mesh of this.collisionMeshes) {
        const originalMaterial = mesh instanceof THREE.Mesh
          ? mesh.material
          : null;
        if (mesh instanceof THREE.Mesh) {
          mesh.material = collisionRaycastMaterial;
        }
        try {
          const intersection = this.raycaster.intersectObject(mesh, false)[0];
          if (intersection) {
            safeDistance = Math.min(
              safeDistance,
              Math.max(0.05, intersection.distance - CAMERA_COLLISION_CLEARANCE),
            );
            this.raycaster.far = safeDistance;
          }
        } finally {
          if (mesh instanceof THREE.Mesh && originalMaterial) {
            mesh.material = originalMaterial;
          }
        }
      }
    }
    return safeDistance;
  }

  private onPointerDown = (event: PointerEvent) => {
    if (!this.controlsEnabled || event.button !== 0) return;
    this.pointerId = event.pointerId;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add("is-orbiting");
  };

  private onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== this.pointerId) return;
    this.orbitYaw -= (event.clientX - this.pointerX) * this.sensitivity;
    const pitchDelta = (event.clientY - this.pointerY) * this.sensitivity;
    if (this.getViewMode() === "first-person") {
      this.firstPersonPitch = clamp(
        this.firstPersonPitch + pitchDelta,
        -1.2,
        1.2,
      );
    } else {
      this.pitch = clamp(this.pitch + pitchDelta, -0.15, 1.15);
    }
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
  };

  private onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointerId) return;
    this.cancelOrbit();
  };

  private onWheel = (event: WheelEvent) => {
    if (!this.controlsEnabled || this.getViewMode() === "first-person") return;
    event.preventDefault();
    this.distance = clamp(
      this.distance + event.deltaY * 0.01,
      2.5,
      16,
    );
  };

  private onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
  };

  private cancelOrbit() {
    if (
      this.pointerId !== null &&
      this.canvas.hasPointerCapture(this.pointerId)
    ) {
      this.canvas.releasePointerCapture(this.pointerId);
    }
    this.pointerId = null;
    this.canvas.classList.remove("is-orbiting");
  }
}
