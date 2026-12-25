import type { NpcDefinition } from "../../game/systems/dialogue/dialogueTypes";

export const carDealerNpc: NpcDefinition = {
  id: "ruined-city-car-dealer",
  name: "Marek Voss",
  role: "Independent Vehicle Dealer",
  faction: "Independent",
  dialogueId: "ruined-city-car-dealer",
  interactionPrompt: "Talk to Marek",
  anchorObjectName: "NPC_CarDealer",
  assetPath: "/assets/npc/CarDealer.glb",
  modelHeight: 2.1,
};
