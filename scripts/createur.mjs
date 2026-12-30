/* Extension du module « Death March - Créateur de personnage ».
 * Ajoute la race et la profession, et toutes les tables du PDF : dons (1d6 puis 1d10),
 * sorts de sang, raison de l'affaiblissement, et le parcours du Witcher's Journal (p. 140). */
import { DONS, RAISONS } from "./contenu.mjs";
import { arme, COMPETENCES, ICONES, profession, race } from "./objets.mjs";
import { nombreDons, nombreSorts, VIDE } from "./regles.mjs";

const G = (label, names, qty = 1) => ({ label, names: [].concat(names), qty });
const o = (label, text = "", w = 1) => ({ label, text, w });
const liste = (...l) => l.map(x => o(x));
const rang = state => state.ranks?.def ?? 0;
export const donsPermis = state => nombreDons({ ...VIDE, sang: rang(state) });

/* ── Parcours, résumé ────────────────────────────────────────────────── */
const PARCOURS = [
  ["education", "Éducation", [
    o("Parmi les anciennes races", "Tu as grandi loin des humains. Ton visage humain a quelque chose d’elfique."), o("En chasseur", "Tu as longtemps traqué les autres sans chercher à te fondre parmi eux. Cela se sent."),
    o("Parmi les humains", "Tu connais leurs usages et tu peux passer pour un citoyen comme un autre.", 3), o("Parmi les vampires", "Tu n’as presque pas connu les autres peuples, et tu gardes tes distances.", 3),
    o("En paria", "Chassé des territoires des tribus, tu as vécu sur les routes."), o("Dans une cour", "Vampires ou mortels, tu as grandi parmi les puissants et tu en as gardé le goût des belles choses.")]],
  ["age", "Âge", [o("Jeune", "Quelques décennies : un seul événement marquant.", 2), o("Jeune adulte", "Quelques siècles : trois événements marquants.", 3), o("Adulte", "Plusieurs siècles : cinq événements marquants.", 5)]],
  ["personality", "Personnalité", liste("Secret", "Rebelle", "Violent", "Idéaliste", "Contemplatif", "Sévère", "Trompeur", "Amical", "Arrogant", "Nerveux")],
  ["pride", "Fierté", liste("Son style", "Sa force physique", "Sa demeure", "Sa lignée", "Son savoir", "Ses accomplissements", "Son charisme", "Ses biens", "Sa résistance", "Ses talents")],
  ["hatred", "Haine", liste("L’arrogance", "La société", "Les proies qui se débattent", "Les proies trop faciles", "Les humains", "La magie", "Les fausses légendes sur les vampires", "L’une des anciennes races", "Être blessé ou offensé", "Ceux qui font du mal à ses amis")],
  ["blood", "Rapport au sang", [o("Abstinent", "Tu n’en bois plus."), o("À convaincre", "Il faut insister pour que tu en boives."), o("Une ou deux fois par semaine", ""), o("En société", "Tu bois quand les autres boivent.", 4), o("Un peu trop pendant les fêtes", ""), o("Toutes les nuits", ""), o("Dépendant", "Tu ne sais plus t’en passer.")]],
  ["reason", "Pourquoi n’a-t-il pas toute sa puissance ?", RAISONS.map(([nom, texte]) => o(nom, texte))]
];
const STYLES = ["clothing", "hair", "affectation"];

export async function register({ RACES, PROFESSIONS }) {
  RACES.vampire = {
    name: "Vampire supérieur", label: "Vampire supérieur", source: "Création maison (PDF Profession - Vampire superieur)", supplement: true, homebrew: true, bond: "vampire", img: ICONES.race, age: [40, 500], magic: false,
    mods: { dex: 1, body: 1 }, skills: {}, lean: {}, perks: ["Corps d’un autre monde : DEX +1, COR +1", "Immortel : régénère au prix de son sang", "Ignore l’argent et le feu ordinaire", "Ni reflet, ni ombre"],
    socialText: "Celui de l’humain ou de l’elfe pour qui il se fait passer ; haï et craint partout dès qu’il est démasqué",
    lifeTables: (_state, style) => [...PARCOURS.map(([key, label, options]) => ({ key, label, options })), ...style.filter(t => STYLES.includes(t.key))],
    lifeEvents: state => [1, 3, 5][state.life?.sel?.age ?? 0] ?? 1,
    /* Les événements se répartissent sur toute sa vie. */
    eventAge: (state, i) => { const n = [1, 3, 5][state.life?.sel?.age ?? 0] ?? 1; return Math.max(1, Math.round((Number(state.age) || 100) * (i + 1) / (n + 1))); }
  };
  PROFESSIONS.vampire = {
    name: "Vampire supérieur", bondName: "Vampire supérieur", source: "Création maison (PDF Profession - Vampire superieur)", supplement: true, homebrew: true, bond: "vampire", img: ICONES.profession, vigor: 0, def: "Don du sang", defStat: "will",
    skills: [...COMPETENCES], choices: [],
    stats: { will: 10, ref: 9, dex: 7, body: 7, emp: 6, spd: 6, int: 5, cra: 2, luck: 3 }, sw: { def: 12, brawling: 11, dodge: 9, stealth: 7, awareness: 6, athletics: 6, resistmagic: 5, seduction: 5, deceit: 5, intimidation: 4, socialetq: 3 },
    pickup: { physique: 7, endurance: 6, charisma: 5, persuasion: 6, resistcoerc: 6, courage: 5, perception: 5, wilderness: 4, education: 4, grooming: 3, streetwise: 3 },
    coin: 100, pick: 5,
    gear: [G("Bijou", "Jewelry"), G("Cheval", "Horse"), G("Eau de toilette", "Perfume/Cologe"), G("Herbes anesthésiantes", "Numbing Herbs", 5), G("Journal cadenassé", "Journal/Ledger"), G("Matériel d’alchimie", "Alchemy Set"),
      G("Nécessaire d’écriture", "Writing Kit"), G("Poche secrète", "Secret Pocket"), G("Trousse de chirurgien", "Surgeon's Kit"), G("Vêtements à la mode", "Fashionable Clothing")],
    /* Le tirage uniforme parmi les 30 dons équivaut à 1d6 pour la liste, puis 1d10. */
    magic: [
      { kind: "spell", class: "don-du-sang", label: "Dons du sang", n: donsPermis },
      { kind: "spell", class: "sort-de-sang", label: "Sorts de sang (Hémomancie)", n: (state, nameOf) => (state.magic?.[0] ?? []).some(u => nameOf(u) === "Hémomancie") ? nombreSorts(0) : 0 }
    ],
    derived: state => ({ sta: rang(state) }),
    items: state => [arme("griffes", rang(state)), arme("morsure", rang(state))]
  };
  return [race(), profession()];
}
export { DONS };
