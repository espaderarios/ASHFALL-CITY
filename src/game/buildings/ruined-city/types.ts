/** Small serializable types used by the per-building configuration files. */
export interface BuildingVector3 {
  x: number;
  y: number;
  z: number;
}

export interface BuildingTransformConfig {
  /** Position in the Ruined City source-model coordinate system (before city scale/rotation). */
  position?: BuildingVector3;
  /** Euler rotation in degrees, applied in XYZ order. */
  rotationDegrees?: BuildingVector3;
  /** Uniform scale or per-axis scale. */
  scale?: number | BuildingVector3;
}

/** Local axis that points toward the front of a showroom vehicle model. */
export type DriveForwardAxis = "-X" | "+X" | "-Z" | "+Z";

export interface DisplayVehicleSlot {
  /** Stable identifier for this showroom slot. */
  id: string;
  /** Human-readable slot label, e.g. "Car 1". */
  label: string;
  /** Exact name of the Empty/marker object in the individual building GLB (Car1, Car2, Car3). */
  anchorObjectName: string;
  /** Public GLB URL. Leave null to reserve the slot without loading a car. */
  asset: string | null;
  /** Alternative URLs tried only when the primary GLB URL fails to load. */
  assetFallbacks?: string[];
  /** Additional size multiplier applied to the vehicle model. */
  scale: number;
  /** Local axis that points toward the front of this vehicle GLB. */
  driveForwardAxis?: DriveForwardAxis;
  /** Optional rotation correction applied after the anchor's Blender rotation. */
  rotationOffsetDegrees?: BuildingVector3;
  /** Nudges the car from its anchor, in world units along the building's axes. Y is up. */
  positionOffset?: BuildingVector3;
}

export interface RuinedCityBuildingDefinition {
  id: string;
  displayName: string;
  /** Exact name of the building root inside its GLB. If absent at runtime, the GLB scene root is used. */
  sourceObjectName: string;
  /** URL of this building's separate GLB file. Each building can be uploaded independently. */
  assetPath?: string;
  /** Name of an anchor already present in RuinedCity.glb used to locate this optional asset. */
  proximityAnchorObjectName?: string;
  /** Player distance at which the separate building GLB should begin loading. */
  proximityLoadRadius?: number;
  /** Larger distance at which the loaded building may be released. */
  proximityUnloadRadius?: number;
  enabled: boolean;
  /** Leave undefined to use the position/rotation/scale authored in Blender. */
  transform?: BuildingTransformConfig;
  /** Static showroom cars positioned by named anchor objects inside this building GLB. */
  displayVehicles?: DisplayVehicleSlot[];
  /** Draws axes at display slots in development builds when true. */
  showDisplaySlotHelpers?: boolean;
}
