import * as THREE from "three";
import type { WorldBounds } from "./collision";
import { CollisionLayer } from "./collisionLayers";
import type { PhysicsWorld } from "./physicsWorld";

/** Ashfall's ground is aligned to this height when it loads. */
export const BASE_GROUND_Y = 0;

/**
 * A solid floor under the whole playable area, for places the authored ground
 * does not reach. It is drawn just below the real ground so it only shows
 * through gaps.
 */
export function addBaseGround(
  physics: PhysicsWorld,
  scene: THREE.Scene,
  bounds: WorldBounds,
) {
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;

  physics.addStaticBox(
    "ashfall-city",
    new THREE.Vector3(centerX, BASE_GROUND_Y - 0.5, centerZ),
    new THREE.Vector3(width / 2, 0.5, depth / 2),
    CollisionLayer.WalkableSurface,
    { friction: 0.95, restitution: 0 },
  );

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshLambertMaterial({ color: 0x3a4424 }),
  );
  floor.name = "Base_Ground";
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, BASE_GROUND_Y - 0.05, centerZ);
  scene.add(floor);
}
