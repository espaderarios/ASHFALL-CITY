import * as THREE from "three";
import { PhysicsWorld } from "../physics/physicsWorld";

export class PhysicsDebugRenderer {
  readonly object: THREE.LineSegments;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.LineBasicMaterial({
    vertexColors: true,
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  private vertexAttribute: THREE.BufferAttribute | null = null;
  private colorAttribute: THREE.BufferAttribute | null = null;

  constructor() {
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.name = "PhysicsDebugColliders";
    this.object.visible = false;
    this.object.frustumCulled = false;
    this.object.renderOrder = 1000;
  }

  update(physics: PhysicsWorld) {
    const buffers = physics.debugRender();
    const vertexCount = buffers.vertices.length / 3;
    if (
      !Number.isInteger(vertexCount) ||
      buffers.colors.length !== vertexCount * 4
    ) {
      throw new Error("Rapier debug-render buffers have inconsistent lengths.");
    }

    if (
      !this.vertexAttribute ||
      this.vertexAttribute.array.length !== buffers.vertices.length
    ) {
      this.vertexAttribute = new THREE.BufferAttribute(
        new Float32Array(buffers.vertices.length),
        3,
      );
      this.colorAttribute = new THREE.BufferAttribute(
        new Float32Array(vertexCount * 3),
        3,
      );
      this.geometry.setAttribute("position", this.vertexAttribute);
      this.geometry.setAttribute("color", this.colorAttribute);
    }

    this.vertexAttribute.array.set(buffers.vertices);
    this.vertexAttribute.needsUpdate = true;
    if (!this.colorAttribute) {
      throw new Error("Physics debug color attribute was not initialized.");
    }
    const colorValues = this.colorAttribute.array;
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      const source = vertex * 4;
      const target = vertex * 3;
      colorValues[target] = buffers.colors[source];
      colorValues[target + 1] = buffers.colors[source + 1];
      colorValues[target + 2] = buffers.colors[source + 2];
    }
    this.colorAttribute.needsUpdate = true;
    this.geometry.setDrawRange(0, buffers.vertices.length / 3);
  }

  setVisible(visible: boolean) {
    this.object.visible = visible;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
