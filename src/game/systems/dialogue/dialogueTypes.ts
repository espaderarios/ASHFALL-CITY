/** ASHFALL CITY - shared NPC dialogue and identity types. */
export type DialogueAction =
  | { type: "open_dealership"; dealershipId: string }
  | { type: "close_dialogue" };

export interface DialogueChoice {
  id: string;
  text: string;
  nextNodeId?: string | null;
  action?: DialogueAction;
}

export interface DialogueNode {
  id: string;
  text: string;
  choices: DialogueChoice[];
}

export interface DialogueDefinition {
  id: string;
  startNodeId: string;
  nodes: Record<string, DialogueNode>;
}

export interface NpcDefinition {
  id: string;
  name: string;
  role: string;
  faction: string;
  dialogueId: string;
  interactionPrompt: string;
  anchorObjectName: string;
  /** GLB containing the NPC model and animation clips. */
  assetPath: string;
  /** Desired rendered height in Ashfall City world units. Defaults to 2.1. */
  modelHeight?: number;
  /** Horizontal distance at which the player can interact with this NPC. */
  interactionRadius?: number;
}
