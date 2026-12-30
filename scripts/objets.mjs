/* Fabrique les objets Death March : race, profession, dons, sorts, dévotions, armes.
 * Sans accès au monde : sert au compendium, au créateur de personnage et aux tests. */
import { DONS, SORTS, DEVOTIONS, CAPACITES, PALIERS } from "./contenu.mjs";
import { ID, SYSTEME, MODULAIRE, MECANIQUES, armes, defensesDe, mecanique } from "./regles.mjs";

const PDF = "Profession - Vampire superieur (PDF)";
const action = (target, value) => ({ type: "modify", target, op: "add", value: String(value), when: "always", gate: "always", condition: "", fireCap: "", lasts: "untilEffectEnds" });
/** Effet au format du système. `statut` : clause sur mesure (malus aux jets, etc.). */
export function effet(nom, { mods = [], autres = [], statut = null, img = "icons/svg/aura.svg", disabled = false, transfer = true, description = "", drapeaux = {} } = {}) {
  const sys = { actions: [...mods.map(m => action(m.cible, m.valeur)), ...autres] };
  if (statut) sys.customStatus = { enabled: true, ...statut };
  return { name: nom, img, type: "base", disabled, transfer, description, statuses: statut ? [statut.id] : [], flags: { [SYSTEME]: sys, [ID]: drapeaux } };
}
const mod = (cible, valeur) => ({ cible, valeur });

/* ── Icônes ──────────────────────────────────────────────────────────── */
export const ICONES = {
  race: "icons/magic/death/mouth-teeth-fangs-vampire.webp", profession: "icons/magic/death/mouth-bite-fangs-vampire.webp",
  griffes: "icons/commodities/biological/hand-clawed-grey.webp", morsure: "icons/creatures/abilities/fang-tooth-blood-red.webp",
  "cauchemars": "icons/magic/control/fear-fright-monster-purple-blue.webp", "illusions": "icons/magic/perception/mask-stone-eyes-orange.webp", "telepathie": "icons/magic/perception/third-eye-blue-red.webp",
  "regard": "icons/magic/perception/eye-ringed-glow-angry-large-red.webp", "murmure": "icons/magic/control/control-influence-puppet.webp", "majeste": "icons/magic/control/control-influence-crown-gold.webp",
  "terreur": "icons/magic/control/fear-fright-monster-red.webp", "onde-psychique": "icons/magic/unholy/beam-ringed-impact-purple.webp", "visage-et-voix-voles": "icons/magic/control/fear-fright-mask-orange.webp",
  "memoire-du-sang": "icons/commodities/biological/organ-heart-red.webp", "drain-de-vitalite": "icons/magic/control/energy-stream-link-large-white.webp", "rage-de-sang": "icons/magic/control/buff-strength-muscle-damage-red.webp",
  "cri": "icons/creatures/abilities/mouth-teeth-human.webp", "bond": "icons/creatures/abilities/cougar-pounce-stalk-black.webp", "pas-d-ombre": "icons/magic/air/air-smoke-casting.webp",
  "corps-d-ombre": "icons/magic/perception/shadow-stealth-eyes-purple.webp", "tombe-de-terre": "icons/magic/death/hand-dirt-undead-zombie.webp", "sang-acide": "icons/creatures/abilities/fang-tooth-poison-green.webp",
  "forme-de-guerre": "icons/creatures/abilities/bear-roar-bite-brown.webp", "renaissance-de-cendres": "icons/magic/death/skull-fire-white-yellow.webp", "commander-aux-vampires": "icons/creatures/abilities/wolf-heads-swirl-purple.webp",
  "nuee": "icons/creatures/mammals/bats-movement-flying-black.webp", "brouillard": "icons/magic/air/fog-gas-smoke-dense-white.webp", "blizzard": "icons/magic/air/wind-weather-snow-gusts.webp",
  "racines": "icons/magic/control/debuff-chains-ropes-net-green.webp", "pestilence": "icons/creatures/mammals/rodent-rat-diseaed-gray.webp", "malediction-de-la-faim": "icons/creatures/abilities/mouth-teeth-lamprey-red.webp",
  "fils-de-chair": "icons/magic/death/undead-zombie-grave-green.webp", "domaine": "icons/magic/death/grave-tombstone-glow-tan.webp", "hemomancie": "icons/magic/death/blood-corruption-vomit-red.webp",
  "lame-de-sang": "icons/creatures/abilities/stinger-spine-horn-blood.webp", "aiguilles": "icons/creatures/abilities/mouth-teeth-rows-needles-purple.webp", "caillot": "icons/commodities/biological/pustules-red.webp",
  "entraves": "icons/magic/control/debuff-chains-shackle-movement-red.webp", "hemorragie": "icons/commodities/biological/organ-heart-pink.webp", "ebullition": "icons/commodities/biological/organ-intestines-red.webp",
  "sceau-rouge": "icons/magic/death/skull-horned-goat-pentagram-red.webp", "pluie-ecarlate": "icons/magic/air/weather-clouds-rain.webp",
  devotion: "icons/magic/unholy/hand-claw-glow-orange.webp", ancien: "icons/magic/death/skull-humanoid-crown-white-blue.webp"
};

/* ── Race ────────────────────────────────────────────────────────────── */
const contextuel = (nom, liste) => effet(nom, { disabled: true, description: "<p>À activer seulement si ce statut s’applique.</p>", mods: liste });
const social = v => ["seduction", "charisma", "persuasion", "leadership"].map(k => mod(`system.skills.emp.${k}.modifier`, v));
export function race() {
  return {
    name: "Vampire supérieur", type: "race", img: ICONES.race,
    system: {
      source: PDF, creatureType: "vampire", nightVision: "night",
      qualities: {
        box1: { name: "Corps d’un autre monde", description: "<p>+1 en DEX et en COR, même au-delà de 10. Aucun malus en faible lumière ; piste à l’odorat seul. Les nuits de pleine lune : +2 aux jets de don et double d’END regagnée.</p>" },
        box2: { name: "Immortel", description: "<p>Seul un autre vampire supérieur peut le tuer pour de bon. Il ne fait jamais de jet de sauvegarde contre la mort et régénère à chaque round, au prix de son sang.</p>" },
        box3: { name: "Ni argent, ni flammes, ni médaillon", description: "<p>Ignore les dégâts supplémentaires de l’argent, le feu ordinaire et l’état En feu. +2 contre les charmes magiques. Indécelable par les médaillons et la détection magique.</p>" },
        box4: { name: "Vulnérabilités", description: "<p>Ni reflet, ni ombre (Vigilance SD 16, ou 12 en cas de soupçon). Les dégâts directs du feu magique l’atteignent. Huile contre les vampires : +5. Sang noir : pas d’END, 3 PS par round et plus de régénération jusqu’à Résilience SD 20. Poussière de lune : 20 rounds sans régénération ni formes.</p>" }
      },
      description: "<p>Race jouable, création maison. Va toujours avec la profession Vampire supérieur.</p><p>Chez lui, l’END est une réserve de sang : elle paie tout et ne revient que de la moitié de sa RÉC par nuit, ou en buvant.</p>"
    },
    effects: [
      effet("Corps d’un autre monde", { mods: [mod("system.stats.dex.modifier", 1), mod("system.stats.body.modifier", 1)] }),
      effet("Immortel", { autres: [{ type: "suppress", what: "death" }], description: "<p>Pas de malus d’agonie ni de jet de mort : le module gère son état.</p>" }),
      contextuel("Démasqué : haï", social(-2)),
      contextuel("Démasqué : craint", [mod("system.skills.will.intimidation.modifier", 1), mod("system.skills.emp.charisma.modifier", -1)])
    ],
    flags: { [ID]: { cle: "race" } }
  };
}

/* ── Profession ──────────────────────────────────────────────────────── */
const cap = (nom, stat, isMagical = true) => {
  const texte = Object.entries(CAPACITES).find(([k]) => k.replace(/ \(.*\)$/, "") === nom)?.[1] ?? "";
  return { skillName: nom, stat, definition: texte, level: 0, isMagical, ipRanks: 0 };
};
const vide = () => ({ skillName: "", stat: "", definition: "", level: 0, isMagical: false, ipRanks: 0 });
export const COMPETENCES = ["athletics", "brawling", "deceit", "dodge", "socialetq", "stealth", "intimidation", "resistmagic", "seduction", "awareness"];
export function profession() {
  const paliers = PALIERS.map(p => `<li><strong>Niveau ${p.niveau}, ${p.nom}.</strong> ${p.texte} (EMP ${p.emp})</li>`).join("");
  return {
    name: "Vampire supérieur", type: "profession", img: ICONES.profession,
    system: {
      source: PDF, vigor: 0, canUseFoci: false, professionSkills: [...COMPETENCES], skillChoices: [],
      definingSkill: { ...cap("Don du sang", "will"), definition: "<p>Règle les griffes, la morsure, la régénération, la réserve de sang et le nombre de dons (1, puis 2 au niveau 5 et 3 au niveau 10). Sert aussi à garder figure humaine : SD 14 pour boire à un volontaire, 16 sous le seuil de blessure, 18 pour griffer, 22 pour mordre en plein combat.</p>" },
      skillPath1: { pathName: "La Bête", skill1: cap("Corps surnaturel", "", false), skill2: cap("Célérité", "ref", false), skill3: cap("Chair souveraine", "body", false) },
      skillPath2: { pathName: "L’Ombre", skill1: cap("Forme de brume", "will"), skill2: cap("Forme de chauve-souris", "body"), skill3: cap("Invisibilité supérieure", "dex") },
      skillPath3: { pathName: "Le Seigneur", skill1: cap("Don ancien", "will"), skill2: cap("Dévotion", "will"), skill3: cap("Don primordial", "will") },
      description: "<p>Création maison. Réservé à la race Vampire supérieur. Équipement : 5 au choix ; 2d6 x 100 couronnes. Statut social : celui de l’humain ou de l’elfe pour qui il se fait passer ; haï et craint partout dès qu’il est démasqué.</p><p>Tout se règle par les niveaux : caractéristiques, armes et réserve de sang suivent automatiquement. Le panneau « Sang » réunit les actions du vampire.</p>"
    },
    effects: [],
    flags: {
      [ID]: { cle: "profession" },
      /* La dixième capacité : même emplacement que les branches de « Professions modulaires ». */
      [MODULAIRE]: { columnCount: 4, extraPaths: [{ pathName: "L’Ancien invisible",
        skill1: { skillName: "Sang de l’Ancien", stat: "will", level: 0, isMagical: true, ipRanks: 0,
          definition: `<p>Conditions : Don du sang 10, Don primordial 10, Chair souveraine 5, Invisibilité supérieure 5, et un rite joué en partie. Chaque niveau coûte le double.</p><ul>${paliers}</ul>` },
        skill2: vide(), skill3: vide() }] }
    }
  };
}

/* ── Dons, sorts et dévotions : des « spell », pour l'onglet Magie et la barre ── */
const VERSION = ["Ordinaire", "Ancien", "Primordial"];
const sortDeBase = (nom, img, classe, system, drapeaux) => ({
  name: nom, type: "spell", img,
  system: { source: PDF, class: classe, spellForm: "gift", spellType: "novice", school: "mixed", narrative: true, targetType: "direct", staminaCost: 10, defense: [], range: "", ...system },
  effects: [], flags: { [ID]: drapeaux }
});
const defenses = m => [...new Set(defensesDe(m).map(k => ({ resistmagic: "resistmagic", dodge: "dodge", melee: "block" })[k] ?? "gm"))];   // valeurs admises par le système
/** Un sort présenté comme dans les livres. */
export const blocSort = s => `<p><strong>Coût en END :</strong> ${s.cout}</p><p><strong>Effet :</strong> ${s.texte}</p><p><strong>Portée :</strong> ${s.portee}</p><p><strong>Durée :</strong> ${s.duree}</p><p><strong>Défense :</strong> ${s.defense}</p>`;
const PORTEES = { "lame-de-sang": { range: "", areaShape: "self", duration: { value: "2d10", unit: "rounds" } }, "aiguilles": { range: "20m" }, "caillot": { range: "", areaShape: "self", duration: { value: "10", unit: "rounds" } }, "entraves": { range: "10m" }, "hemorragie": { range: "20m" }, "ebullition": { range: "10m" }, "sceau-rouge": { range: "", areaShape: "touch", duration: { value: "28", unit: "days" } }, "pluie-ecarlate": { range: "", areaShape: "radius", areaSize: 20, targetType: "area", duration: { value: "5", unit: "rounds" } } };
export function don(id) {
  const d = DONS.find(x => x.id === id), m = MECANIQUES[id];
  return sortDeBase(d.nom, ICONES[id], "don-du-sang", {
    staminaCost: m.cout ?? 10, defense: defenses(mecanique(id, 0)),
    effect: d.textes.map((t, i) => `<p><strong>${VERSION[i]}.</strong> ${t}</p>`).join("") + `<p><strong>Défense :</strong> ${d.defense}</p>`, description: `<p><em>${d.titre} (${d.de}). Source : ${d.source}.</em></p>`
  }, { don: id, primordial: false });
}
export function sort(id) {
  const s = SORTS.find(x => x.id === id);
  return sortDeBase(s.nom, ICONES[id], "sort-de-sang", { staminaCost: s.cout, defense: defenses(MECANIQUES[id]), ...PORTEES[id], effect: blocSort(s), description: "<p><em>Sort de sang, accessible par le don Hémomancie. Se paie en END, ou en PS s’il n’en a plus.</em></p>" }, { sort: id });
}
export function devotion(id) {
  const v = DEVOTIONS.find(x => x.id === id), noms = v.dons.map(x => DONS.find(d => d.id === x).nom);
  return sortDeBase(v.nom, ICONES.devotion, "devotion", { effect: `<p>${v.texte}</p>`, description: `<p><em>Dévotion : ${noms.join(" + ")}. Coûte le plus cher des deux dons, plus 5 END.</em></p>` }, { devotion: id });
}

/* ── Armes naturelles ────────────────────────────────────────────────── */
/** Champs qui dépendent du niveau et des effets en cours. */
export function champsArme(sorte, niveau, { rage = 0, imparable = false, qualites = [] } = {}) {
  const a = armes(niveau), g = sorte === "griffes", q = g ? ["bleeding"] : ["bleeding", a.iap ? "improvedArmorPiercing" : "armorPiercing"];
  if (g && a.equilibre) q.push("balanced");
  if (imparable) q.push("crushingForce");
  if (g) for (const x of qualites) if (!q.includes(x)) q.push(x);
  return { damage: (g ? a.griffes : a.morsure) + (rage ? `+${rage}d6` : ""), qualities: q, qualityValues: { bleeding: String(g ? a.saignement : 100) } };
}
export function arme(sorte, niveau = 1) {
  const g = sorte === "griffes";
  return {
    name: g ? "Griffes" : "Morsure", type: "weapon", img: ICONES[sorte],
    system: {
      source: PDF, ...champsArme(sorte, niveau), damageTypes: g ? ["slashing", "piercing"] : ["piercing"], weaponType: "melee", skillKey: "brawling", appliesMeleeBonus: false,
      hands: "one", slot: g ? "right" : "left", quick: false, equipped: true, weight: 0, cost: 0, conceal: "T", availability: "common", reliability: { value: 0, max: 0 },
      description: g ? "<p>Attaque rapide ou puissante, blocage et parade. Les dégâts suivent Don du sang et comprennent déjà le bonus de COR. Comptent comme de l’acier.</p>"
        : "<p>Une seule attaque, ni rapide ni puissante. Si elle blesse, le vampire boit : la cible perd encore le sang bu et il regagne de l’END (x1 bête, x2 humain, x3 Mage, sorceleur ou vampire).</p>"
    },
    effects: [], flags: { [ID]: { arme: sorte } }
  };
}

/** Tout le contenu du compendium, classé par dossier. */
export function catalogue() {
  return [
    ["Race et profession", [race(), profession()]],
    ["Armes naturelles", [arme("griffes"), arme("morsure")]],
    ...[1, 2, 3].map(l => [DONS.find(d => d.liste === l).titre, DONS.filter(d => d.liste === l).map(d => don(d.id))]),
    ["Sorts de sang", SORTS.map(s => sort(s.id))],
    ["Dévotions", DEVOTIONS.map(v => devotion(v.id))]
  ];
}
