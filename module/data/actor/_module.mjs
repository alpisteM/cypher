import CharacterData from "./character.mjs";
import NPCData from "./npc.mjs";
import PartyData from "./party.mjs";

export { CharacterData, NPCData, PartyData };

/** Data models keyed by Actor sub-type, for CONFIG.Actor.dataModels. */
export const config = {
  character: CharacterData,
  npc: NPCData,
  party: PartyData
};
