/**
 * The icon of a skill, from its name. The creator, the sentence and advancements make a skill from its name
 * alone, with no compendium entry to take an icon from.
 */

/** English name, Portuguese name and icon (a file of assets/icons/items), in lower case without accents. */
export const SKILL_ICONS = [
  ["animal care", "trato com animais", "dog"],
  ["astronomy", "astronomia", "telescope"],
  ["athletics", "atletismo", "dumbbell"],
  ["attacking", "ataque", "swords"],
  ["biology", "biologia", "microbe"],
  ["charm", "carisma", "speech-heart"],
  ["chemistry", "quimica", "flask"],
  ["crafting", "fabricacao", "tools"],
  ["cybernetics", "cibernetica", "gauntlet-teal"],
  ["deception", "engano", "mask"],
  ["defending", "defesa", "shield"],
  ["disarming traps", "desarmar armadilhas", "timer"],
  ["disguise", "disfarce", "disguise"],
  ["driving", "direcao", "car"],
  ["engineering", "engenharia", "gears"],
  ["escaping", "fuga", "chain"],
  ["farming", "agricultura", "wheat"],
  ["firefighting", "combate a incendios", "extinguisher"],
  ["forensics", "ciencia forense", "fingerprint"],
  ["gathering information", "coleta de informacoes", "speech"],
  ["geology", "geologia", "rock"],
  ["gunnery", "artilharia", "crosshair"],
  ["gymnastics", "ginastica", "figure"],
  ["hacking", "invasao de sistemas", "terminal"],
  ["healing", "cura", "heart-cross-green"],
  ["heavy equipment operation", "operacao de equipamento pesado", "hook"],
  ["history", "historia", "scroll"],
  ["identifying", "identificacao", "lens"],
  ["initiative", "iniciativa", "hourglass"],
  ["intimidation", "intimidacao", "rage"],
  ["lockpicking", "arrombamento", "lock"],
  ["magic lore", "conhecimento magico", "grimoire"],
  ["mathematics", "matematica", "calculator"],
  ["mechanics", "mecanica", "gear"],
  ["mining", "mineracao", "pickaxe"],
  ["navigation", "navegacao", "compass"],
  ["outdoor survival", "sobrevivencia ao ar livre", "campfire"],
  ["perception", "percepcao", "eye"],
  ["performance", "atuacao", "music"],
  ["philosophy", "filosofia", "yinyang"],
  ["physics", "fisica", "atom"],
  ["pickpocketing", "furto de bolsos", "pouch"],
  ["piloting", "pilotagem", "plane"],
  ["piloting spacecraft", "pilotagem de nave espacial", "spaceship"],
  ["psychic lore", "conhecimento psiquico", "intellect-pink"],
  ["psychology", "psicologia", "brain"],
  ["publishing", "editoracao", "book-red"],
  ["recognizing motive", "reconhecer motivacoes", "eye-red"],
  ["religious lore", "conhecimento religioso", "sun"],
  ["riding", "montaria", "horse"],
  ["scavenging", "vasculhar", "crate"],
  ["scribing", "escrita", "quill"],
  ["skilled trade", "oficio especializado", "anvil"],
  ["stealth", "furtividade", "hood"],
  ["systems operation", "operacao de sistemas", "console"],
  ["tracking", "rastreamento", "paw"],
  ["woodcutting", "corte de madeira", "log"],
  ["zero-g fluency", "fluencia em gravidade zero", "astronaut"]
];

/**
 * The icon file of a skill whose name is, or starts with, a known one ("Attacking with axes"); the longest wins.
 * @param {string} [name]
 * @returns {string|null}
 */
export function skillIconName(name) {
  const plain = String(name ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
  let best = null;
  for (const [en, pt, icon] of SKILL_ICONS) {
    for (const known of [en, pt]) {
      const fits = plain === known || (plain.startsWith(known) && /[^a-z]/.test(plain[known.length]));
      if (fits && known.length > (best?.length ?? 0)) best = { length: known.length, icon };
    }
  }
  return best?.icon ?? null;
}
