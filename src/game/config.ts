import * as THREE from "three";
import { PLAYER_MODEL_HEIGHT, PLAYER_SPEED } from "./player/animations";

export const MAX_SOLID_COLLIDER_SIZE = 100;
// Balanced defaults for mid-range and integrated-GPU systems. Keep these
// centralized so visual quality can be raised later without rewriting loaders.
export const MAX_RENDER_PIXEL_RATIO = 1.0;
export const DIRECTIONAL_SHADOW_MAP_SIZE = 512;
// Fog is solid at 76, so there is little to see beyond this.
export const CAMERA_FAR_DISTANCE = 90;
// Shadows only exist near the world origin; further away the pass is skipped.
export const SHADOW_UPDATE_RADIUS = 150;
// Resolution drops in steps, down to this, while the frame rate stays low.
export const MIN_RENDER_PIXEL_RATIO = 0.65;
export const LOW_FRAME_RATE = 50;
// Require a healthy frame rate before restoring resolution to avoid oscillation.
export const HIGH_FRAME_RATE = 58;
export const RENDER_PIXEL_RATIO_STEP_DOWN = 0.15;
export const RENDER_PIXEL_RATIO_STEP_UP = 0.05;
// Refresh the dynamic shadow map periodically instead of on every rendered frame.
export const SHADOW_REFRESH_INTERVAL_FRAMES = 3;
export const SHADOW_CAST_MIN_HEIGHT = 0.75;
export const SHADOW_CAST_MAX_FOOTPRINT = 40;
export const SHADOW_RECEIVE_MIN_EXTENT = 1.25;
// Progressive environment rendering. These distances are measured from the
// player in world units; hysteresis prevents objects flickering at the edge.
export const WORLD_STREAM_LOAD_DISTANCE = 95;
export const WORLD_STREAM_UNLOAD_DISTANCE = 110;
export const WORLD_STREAM_UPDATE_INTERVAL = 0.25;

export function shouldCastEnvironmentShadow(size: THREE.Vector3): boolean {
  return (
    size.y >= SHADOW_CAST_MIN_HEIGHT &&
    size.x <= SHADOW_CAST_MAX_FOOTPRINT &&
    size.z <= SHADOW_CAST_MAX_FOOTPRINT
  );
}

export function shouldReceiveEnvironmentShadow(
  size: THREE.Vector3,
  isGroundOrWalkable = false,
): boolean {
  return (
    isGroundOrWalkable ||
    Math.max(size.x, size.y, size.z) >= SHADOW_RECEIVE_MIN_EXTENT
  );
}

export const RUINED_CITY_ASSET = "/assets/environment/RuinedCity.glb";
export const BUS_STOP_ASSET = "/assets/buildings/RuinedCity_BusStop.glb";
// Ruined City buildings are loaded as separate GLB files from their definitions.
export const RUINED_CITY_SCALE = 3;
export const BUS_STOP_SCALE = (1 / 3) * RUINED_CITY_SCALE;
// BUS STOP EDITING:
// - Rotation values are degrees. Y rotates the stop left/right around its base.
// - Position offsets are world-space units applied AFTER ground alignment.
// - Positive X moves toward world +X, positive Y raises it, positive Z moves +Z.
export const BUS_STOP_ROTATION_DEGREES = { x: 0, y: 90, z: 0 };
export const BUS_STOP_POSITION_OFFSET = { x: -5, y: 0, z: 0 };
export const RUINED_CITY_PLACEMENT_CENTER = new THREE.Vector3(-375, -20, 75);
export const RUINED_CITY_GROUND_CLEARANCE = 0.005;
// Set to { x, z } to force the Ruined City position inside AshfallCity.glb.
// Leave null to let the scene search AshfallCity for the emptiest spot.
export const RUINED_CITY_PLACEMENT_OVERRIDE: { x: number; z: number } | null = { x: -500, z: 100 };
export const RUINED_CITY_PLACEMENT_MARGIN = 20;
// Raises (+) or lowers (-) the Ruined City relative to AshfallCity's ground.
// 0 puts both grounds at the same height; keep the result between -80 and 120.
export const RUINED_CITY_ELEVATION_OFFSET = 15;
// Swimming: the character swims once water reaches above the head, and
// treads water when standing still in water that deep.
export const SWIM_ENTER_DEPTH = PLAYER_MODEL_HEIGHT + 0.1;
export const SWIM_EXIT_DEPTH = 1.55;
export const SWIM_FEET_BELOW_SURFACE_TREADING = 1.45;
export const SWIM_FEET_BELOW_SURFACE_SWIMMING = 1.2;
export const SWIM_SPEED = PLAYER_SPEED * 0.6;
export const SWIM_FAST_SPEED = PLAYER_SPEED * 0.85;
export const WADE_START_DEPTH = 0.8;
export const WADE_SPEED_SCALE = 0.7;
export const BUS_STOP_PLATFORM_CLEARANCE = 0.12;
export const PLAYER_SPAWN_CLEARANCE = 0.025;

// Underwater diving and breathing. Values are approximate world metres/seconds.
export const MAX_SWIM_DIVE_DEPTH = 9;
export const SWIM_DIVE_SPEED = 2.7;
export const SWIM_BED_CLEARANCE = 0.85;
export const MAX_OXYGEN_SECONDS = 45;
export const OXYGEN_DRAIN_PER_SECOND = 1;
export const OXYGEN_REFILL_PER_SECOND = 2.4;
