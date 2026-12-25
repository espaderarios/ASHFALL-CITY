import type { SwimStatus } from "./player/swimming";
import type { VehicleMode } from "./systems/vehicles/characterState";
import type { NearbyNpcTarget } from "./systems/npc/npcTypes";

/** How the running game and React UI communicate. */
export interface GameCallbacks {
  onNearbyContact: (nearby: boolean) => void;
  onNearbyNpc: (npc: NearbyNpcTarget | null) => void;
  onNpcInteract: (npcId: string) => void;
  /** React-owned dialogue state read by the game loop to select NPC animations. */
  activeDialogueNpcId: string | null;
  /** React-owned vehicle ownership; the game loop activates owned showroom stock. */
  getOwnedVehicleIds: () => string[];
  /** Vehicle purchased most recently; the game places a navigation beacon above it. */
  guidedVehicleId: string | null;
  onVehicleStateChange: (state: VehicleMode) => void;
  onVehicleNotice: (message: string) => void;
  onContact: () => void;
  onLeaveContact: () => void;
  onLoadingProgress: (progress: number, label: string) => void;
  onSceneReady: () => void;
  onSceneError: (message: string) => void;
  onSwimStatusChange: (status: SwimStatus | null) => void;
}
