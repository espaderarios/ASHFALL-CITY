import type { DialogueDefinition } from "../../game/systems/dialogue/dialogueTypes";

export const carDealerDialogue: DialogueDefinition = {
  id: "ruined-city-car-dealer",
  startNodeId: "greeting",
  nodes: {
    greeting: {
      id: "greeting",
      text: "Easy, stranger. This lot's still open... barely. Looking for wheels?",
      choices: [
        {
          id: "browse",
          text: "Show me the vehicles.",
          action: { type: "open_dealership", dealershipId: "car-dealership" },
        },
        { id: "prices", text: "Why are these vehicles so expensive?", nextNodeId: "pricing" },
        { id: "repairs", text: "Do you repair vehicles?", nextNodeId: "repairs" },
        { id: "information", text: "What happened to this city?", nextNodeId: "city_information" },
        { id: "goodbye", text: "Nothing. Goodbye.", nextNodeId: null },
      ],
    },
    pricing: {
      id: "pricing",
      text: "You think good vehicles grow on trees? Parts are scarce. Fuel is worse. You're paying for something that can actually get you out of here.",
      choices: [{ id: "back", text: "Let me see the vehicles.", nextNodeId: "greeting" }],
    },
    repairs: {
      id: "repairs",
      text: "I can repair a few things, provided you've got the money and the parts. Bring your vehicle around when you're ready.",
      choices: [{ id: "back", text: "Maybe another time.", nextNodeId: "greeting" }],
    },
    city_information: {
      id: "city_information",
      text: "This city used to have everything. Now the powerful take what they want, and everyone else tries to survive.",
      choices: [{ id: "back", text: "Tell me about your vehicles.", nextNodeId: "greeting" }],
    },
  },
};
