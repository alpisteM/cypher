import AbilityData from "./ability.mjs";
import ArmorData from "./armor.mjs";
import ArtifactData from "./artifact.mjs";
import CreatureAbilityData from "./creature-ability.mjs";
import ItemBaseData from "./base.mjs";
import CypherData from "./cypher.mjs";
import EquipmentData from "./equipment.mjs";
import PhysicalItemData from "./physical.mjs";
import { DescriptorData, FocusData, SentenceItemData, SpeciesData, TypeData } from "./sentence.mjs";
import SkillData from "./skill.mjs";
import WeaponData from "./weapon.mjs";

export {
  AbilityData,
  ArmorData,
  ArtifactData,
  CreatureAbilityData,
  CypherData,
  DescriptorData,
  EquipmentData,
  FocusData,
  ItemBaseData,
  PhysicalItemData,
  SentenceItemData,
  SkillData,
  SpeciesData,
  TypeData,
  WeaponData
};

/**
 * Data models keyed by Item sub-type, for CONFIG.Item.dataModels.
 */
export const config = {
  type: TypeData,
  descriptor: DescriptorData,
  focus: FocusData,
  species: SpeciesData,
  ability: AbilityData,
  skill: SkillData,
  cypher: CypherData,
  artifact: ArtifactData,
  equipment: EquipmentData,
  weapon: WeaponData,
  armor: ArmorData,
  creatureAbility: CreatureAbilityData
};
