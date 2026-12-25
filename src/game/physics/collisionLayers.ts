export enum CollisionLayer {
  Player = 1 << 0,
  NPC = 1 << 1,
  StaticEnvironment = 1 << 2,
  Vehicle = 1 << 3,
  InteractiveObject = 1 << 4,
  Trigger = 1 << 5,
  Projectile = 1 << 6,
  Debris = 1 << 7,
  WalkableSurface = 1 << 8,
}

const COLLISION_MASKS: Record<CollisionLayer, number> = {
  [CollisionLayer.Player]:
    CollisionLayer.NPC |
    CollisionLayer.StaticEnvironment |
    CollisionLayer.WalkableSurface |
    CollisionLayer.Vehicle |
    CollisionLayer.InteractiveObject |
    CollisionLayer.Debris |
    CollisionLayer.Trigger,
  [CollisionLayer.NPC]:
    CollisionLayer.Player |
    CollisionLayer.StaticEnvironment |
    CollisionLayer.WalkableSurface |
    CollisionLayer.Vehicle |
    CollisionLayer.Debris |
    CollisionLayer.Trigger,
  [CollisionLayer.StaticEnvironment]:
    CollisionLayer.Player |
    CollisionLayer.NPC |
    CollisionLayer.Vehicle |
    CollisionLayer.Projectile |
    CollisionLayer.Debris,
  [CollisionLayer.Vehicle]:
    CollisionLayer.Player |
    CollisionLayer.NPC |
    CollisionLayer.StaticEnvironment |
    CollisionLayer.WalkableSurface |
    CollisionLayer.Vehicle |
    CollisionLayer.Debris |
    CollisionLayer.Trigger,
  [CollisionLayer.InteractiveObject]:
    CollisionLayer.Player | CollisionLayer.Projectile,
  [CollisionLayer.Trigger]:
    CollisionLayer.Player | CollisionLayer.NPC | CollisionLayer.Vehicle,
  [CollisionLayer.Projectile]:
    CollisionLayer.StaticEnvironment |
    CollisionLayer.WalkableSurface |
    CollisionLayer.NPC |
    CollisionLayer.Vehicle |
    CollisionLayer.InteractiveObject,
  [CollisionLayer.Debris]:
    CollisionLayer.Player |
    CollisionLayer.StaticEnvironment |
    CollisionLayer.WalkableSurface |
    CollisionLayer.NPC |
    CollisionLayer.Vehicle |
    CollisionLayer.Debris,
  [CollisionLayer.WalkableSurface]:
    CollisionLayer.Player |
    CollisionLayer.NPC |
    CollisionLayer.Vehicle |
    CollisionLayer.Projectile |
    CollisionLayer.Debris,
};

export function collisionGroupsFor(layer: CollisionLayer) {
  return (((layer & 0xffff) << 16) | (COLLISION_MASKS[layer] & 0xffff)) >>> 0;
}

export function collisionLayersInteract(
  first: CollisionLayer,
  second: CollisionLayer,
) {
  return (
    (COLLISION_MASKS[first] & second) !== 0 &&
    (COLLISION_MASKS[second] & first) !== 0
  );
}
