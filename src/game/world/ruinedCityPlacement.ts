import * as THREE from "three";
import type { WorldBounds } from "../physics/collision";
import {
  RUINED_CITY_PLACEMENT_MARGIN,
  RUINED_CITY_PLACEMENT_OVERRIDE,
} from "../config";
import { debugLog } from "../core/debugLog";

/** Where AshfallCity's ground is and which parts of it are already built up. */
export interface AshfallPlacement {
  groundTopY: number;
  bounds: WorldBounds;
  occupied: WorldBounds[];
}

/** Finds the least-occupied spot inside AshfallCity for the Ruined City. */
export function chooseRuinedCityPlacement(
  { bounds, occupied, groundTopY }: AshfallPlacement,
  width: number,
  depth: number,
): { x: number; y: number; z: number } {
  if (RUINED_CITY_PLACEMENT_OVERRIDE) {
    const { x, z } = RUINED_CITY_PLACEMENT_OVERRIDE;
    return { x, y: groundTopY, z };
  }

  const halfW = width / 2 + RUINED_CITY_PLACEMENT_MARGIN;
  const halfD = depth / 2 + RUINED_CITY_PLACEMENT_MARGIN;
  const stepX = THREE.MathUtils.clamp((bounds.maxX - bounds.minX) / 48, 4, 40);
  const stepZ = THREE.MathUtils.clamp((bounds.maxZ - bounds.minZ) / 48, 4, 40);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  let best: { x: number; z: number; cost: number; overlap: number } | null = null;

  for (let x = bounds.minX; x <= bounds.maxX; x += stepX) {
    for (let z = bounds.minZ; z <= bounds.maxZ; z += stepZ) {
      const minX = x - halfW;
      const maxX = x + halfW;
      const minZ = z - halfD;
      const maxZ = z + halfD;
      let overlap = 0;
      for (const box of occupied) {
        const overlapX = Math.min(maxX, box.maxX) - Math.max(minX, box.minX);
        if (overlapX <= 0) continue;
        const overlapZ = Math.min(maxZ, box.maxZ) - Math.max(minZ, box.minZ);
        if (overlapZ <= 0) continue;
        overlap += overlapX * overlapZ;
      }
      const insideX = Math.max(0, Math.min(maxX, bounds.maxX) - Math.max(minX, bounds.minX));
      const insideZ = Math.max(0, Math.min(maxZ, bounds.maxZ) - Math.max(minZ, bounds.minZ));
      const outside = halfW * 2 * halfD * 2 - insideX * insideZ;
      const cost =
        overlap * 10 +
        outside * 0.5 +
        Math.hypot(x - centerX, z - centerZ) * 0.01;
      if (!best || cost < best.cost) best = { x, z, cost, overlap };
    }
  }

  const chosen = best ?? { x: centerX, z: centerZ, cost: 0, overlap: 0 };
  debugLog("[world] Ruined City placed inside AshfallCity.", {
    x: Number(chosen.x.toFixed(1)),
    z: Number(chosen.z.toFixed(1)),
    footprint: [Number(width.toFixed(0)), Number(depth.toFixed(0))],
    overlappedArea: Number(chosen.overlap.toFixed(0)),
  });
  return { x: chosen.x, y: groundTopY, z: chosen.z };
}
