/* Règles du vampire supérieur, sans aucune dépendance à Foundry.
 * Tout ce qui est chiffré dans le PDF se trouve ici : c'est ce fichier que les tests vérifient. */
import { DONS, SORTS, DEVOTIONS } from "./contenu.mjs";

export const ID = "dm-vampire-superieur";
export const SYSTEME = "witcher-ttrpg-death-march";
export const MODULAIRE = "dm-professions-modulaires";
export const ROUND = 3;                       // secondes par round
export const HEURE = 3600, JOUR = 86400;

const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const entier = v => Math.trunc(Number(v) || 0);
/** La moitié du niveau, 1 au minimum ; 0 sans aucun niveau. */
export const moitie = n => n > 0 ? Math.max(1, Math.floor(n / 2)) : 0;

/* ── Tables par niveau de Don du sang ────────────────────────────────── */
const RANGS = [
  { max: 2, griffes: "2d6", saignement: 25, morsure: "3d6", sang: 1 },
  { max: 4, griffes: "3d6", saignement: 25, morsure: "4d6", sang: 1 },
  { max: 6, griffes: "4d6", saignement: 50, morsure: "4d6+3", sang: 2 },
  { max: 8, griffes: "5d6", saignement: 50, morsure: "5d6+2", sang: 2 },
  { max: 99, griffes: "5d6+3", saignement: 75, morsure: "6d6", sang: 3 }
];
export const armes = niveau => {
  const r = RANGS.find(x => Math.max(1, niveau) <= x.max);
  return { ...r, sangBu: `${r.sang}d6`, equilibre: niveau >= 9, iap: niveau >= 9 };
};
export const regeneration = niveau => [0, 1, 1, 2, 2, 3, 3, 5, 5, 7, 10][borne(entier(niveau), 0, 10)];

/* ── Corps surnaturel ────────────────────────────────────────────────── */
const REF = [0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5], DEX = [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 5], COR = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1];
export const corpsSurnaturel = niveau => { const n = borne(entier(niveau), 0, 10); return { ref: REF[n], dex: DEX[n], body: COR[n] }; };

/* ── Niveaux lus sur l'objet profession ──────────────────────────────── */
export const VIDE = Object.freeze({ sang: 0, corps: 0, celerite: 0, chair: 0, brume: 0, chauveSouris: 0, invisible: 0, donAncien: 0, devotion: 0, primordial: 0, ancien: 0 });
export const estProfession = item => item?.type === "profession" && (item.flags?.[ID]?.cle === "profession" || item.system?.definingSkill?.skillName === "Don du sang");
export function niveaux(item) {
  if (!estProfession(item)) return null;
  const s = item.system, n = (v, j) => Math.max(0, entier(s[`skillPath${v}`]?.[`skill${j}`]?.level));
  const extra = item.flags?.[MODULAIRE]?.extraPaths?.[0]?.skill1;
  return {
    sang: Math.max(0, entier(s.definingSkill?.level)), corps: n(1, 1), celerite: n(1, 2), chair: n(1, 3), brume: n(2, 1), chauveSouris: n(2, 2), invisible: n(2, 3),
    donAncien: n(3, 1), devotion: n(3, 2), primordial: n(3, 3), ancien: extra?.skillName === "Sang de l’Ancien" ? Math.max(0, entier(extra.level)) : 0
  };
}
/** Conditions de Sang de l'Ancien (page 8). */
export const peutDevenirAncien = v => v.sang >= 10 && v.primordial >= 10 && v.chair >= 5 && v.invisible >= 5;

export function bonusCaracteristiques(v) {
  const c = corpsSurnaturel(v.corps), a = v.ancien >= 1 ? 2 : 0;
  return { ref: c.ref + a, dex: c.dex + a, body: c.body + a, spd: moitie(v.celerite) };
}
export const facteurPS = v => v.ancien >= 10 ? 3 : v.ancien >= 1 ? 2 : 1;
export const facteurEND = v => v.ancien >= 1 ? 2 : 1;
/** Maximums, à partir du seuil de blessure (COR + VOL) / 2 hors malus. */
export const maxPS = (seuil, v) => seuil * 5 * facteurPS(v);
export const maxEND = (seuil, v) => (seuil * 5 + v.sang) * facteurEND(v);

/* ── État du corps ───────────────────────────────────────────────────── */
export const ETATS = ["entame", "meurtri", "brise", "gisant", "detruit"];
export const NOMS_ETATS = { entame: "Entamé", meurtri: "Meurtri", brise: "Brisé", gisant: "Gisant", detruit: "Détruit" };
export const COUTS = { entame: 0, meurtri: 2, brise: 4, gisant: 6, detruit: null };
export function etatCorps(ps, max, seuil, detruit = false) {
  if (detruit || (max > 0 && ps <= -max)) return "detruit";
  if (ps <= 0) return "gisant";
  if (ps < seuil) return "brise";
  return ps * 2 < max ? "meurtri" : "entame";
}
export function coutRegeneration(etat, v, gratuit = false) {
  if (etat === "detruit") return null;
  if (gratuit || v.ancien >= 1) return 0;
  return COUTS[v.chair >= 1 ? ETATS[Math.max(0, ETATS.indexOf(etat) - 1)] : etat];
}
export const vitesse = v => v.ancien >= 10 ? 30 : v.ancien >= 7 ? 20 : v.ancien >= 1 ? 15 : regeneration(v.sang);

/** Un round de régénération. Renvoie les nouvelles valeurs et ce qui s'est passé. */
export function unRound({ ps, end, max, seuil, v, gratuit = false, bloque = false, detruit = false }) {
  const etat = etatCorps(ps, max, seuil, detruit), cout = coutRegeneration(etat, v, gratuit);
  if (cout === null || bloque || ps >= max) return { ps, end, etat, cout: 0, gain: 0, bloque: bloque && ps < max, aSec: false };
  if (cout > end) return { ps, end, etat, cout: 0, gain: 0, bloque: false, aSec: true };
  const gain = Math.min(vitesse(v), max - ps);
  return { ps: ps + gain, end: end - cout, etat, cout, gain, bloque: false, aSec: false };
}
/** Plusieurs rounds d'affilée. `payer: false` s'arrête dès qu'il faudrait dépenser du sang. */
export function plusieursRounds(s, rounds, { payer = true } = {}) {
  let { ps, end } = s, faits = 0;
  while (faits < rounds && ps < s.max) {
    const r = unRound({ ...s, ps, end });
    if (!r.gain || (!payer && r.cout > 0)) break;
    ({ ps, end } = r); faits++;
  }
  return { ps, end, faits };
}
/** Sursaut : 1 END = 1 PS, au plus son niveau de Don du sang, jamais gisant. */
export function sursaut({ ps, end, max, seuil, v }, voulu = Infinity) {
  if (["gisant", "detruit"].includes(etatCorps(ps, max, seuil))) return 0;
  return Math.max(0, Math.min(voulu, v.sang, end, max - ps));
}

/* ── Destruction et retour ───────────────────────────────────────────── */
export const semainesRetour = (ps, v) => Math.ceil(Math.max(10, Math.max(0, -ps)) / Math.max(1, v.sang));

/* ── Blessures critiques ─────────────────────────────────────────────── */
export const BLESSURES = {
  simple: { nom: "simple", rang: 0, stabilisation: 2, delai: HEURE, cout: 5 },
  complex: { nom: "complexe", rang: 1, stabilisation: 3, delai: JOUR, cout: 10 },
  difficult: { nom: "difficile", rang: 2, stabilisation: 4, delai: 7 * JOUR, cout: 20 },
  deadly: { nom: "mortelle", rang: 3, stabilisation: 6, delai: 30 * JOUR, cout: 30 }
};
export const blessure = niveau => BLESSURES[niveau] ?? BLESSURES.simple;
export const delaiGuerison = (niveau, v) => Math.round(blessure(niveau).delai / Math.max(1, v.sang));

/* ── Boire ───────────────────────────────────────────────────────────── */
export const IVRESSE = 20;
export const VICTIMES = { bete: { nom: "Bête", mult: 1 }, humain: { nom: "Humain", mult: 2 }, mage: { nom: "Mage, sorceleur ou vampire", mult: 3 }, exsangue: { nom: "Sans sang", mult: 0 } };
/** PS bus dans l'heure écoulée. `gorgees` : [{ t, n }]. */
export const busDansLHeure = (gorgees, maintenant) => (gorgees ?? []).filter(g => maintenant - g.t < HEURE && g.t <= maintenant).reduce((s, g) => s + g.n, 0);

/* ── Masque ──────────────────────────────────────────────────────────── */
export const MASQUE = [["Boire au poignet d’un volontaire", 14], ["Tomber sous son seuil de blessure", 16], ["Griffer pendant un round", 18], ["Mordre en plein combat", 22]];

/* ── Dons ────────────────────────────────────────────────────────────── */
export const VERSIONS = ["ordinaire", "ancien", "primordial"];
export const nombreDons = v => (v.sang >= 1 ? 1 : 0) + (v.sang >= 5 ? 1 : 0) + (v.sang >= 10 ? 1 : 0) + Math.floor(Math.min(10, v.donAncien) / 2);
export const nombrePrimordiaux = v => v.primordial >= 10 ? Infinity : Math.ceil(v.primordial / 2);
export const nombreDevotions = v => [1, 4, 7, 10].filter(n => v.devotion >= n).length;
export const nombreSorts = version => [2, 5, SORTS.length][version] ?? 0;
export function versionDon(v, primordial = false) {
  if (v.ancien >= 10 || v.primordial >= 10 || (primordial && v.primordial >= 1)) return 2;
  return v.donAncien >= 1 ? 1 : 0;
}
/** Valeur ajoutée au d10 et à la VOL pour un jet de don. */
export function niveauDon(v, pleineLune = false) {
  return Math.max(v.sang, v.donAncien, v.devotion, v.primordial) + Math.floor(v.ancien / 2) + (pleineLune ? 2 : 0);
}
export const coutDon = (base, v) => v.ancien >= 4 ? Math.ceil(base / 2) : base;

/* Ce que le PDF exprime en phrases, traduit pour l'automatisation. Un tableau par
 * version : [ordinaire, ancien, primordial]. Une case vide reprend la précédente.
 *  cout     END (10, puis 15 en primordial, sauf indication)
 *  temps    action | round | mouvement | libre
 *  jet      null, un SD, ou la compétence de résistance de la cible
 *  degats   formule ; perce : ignore l'armure
 *  par      compétences de défense possibles ; sdDefense : SD fixe quand le vampire ne fait pas de jet
 *  statuts  états posés sur les cibles ; soi : effet posé sur le vampire */
const R = "resistmagic", C = "resistcoerc", DEF = "defense";
export const NOMS_DEFENSES = { resistmagic: "Résistance à la magie", resistcoerc: "Résistance à la contrainte", awareness: "Vigilance", dodge: "Esquive", athletics: "Repositionnement", melee: "Blocage", physique: "Physique" };
const mod = (cible, valeur) => ({ cible, valeur });
const comp = (stat, cle, valeur) => mod(`system.skills.${stat}.${cle}.modifier`, valeur), carac = (cle, valeur) => mod(`system.stats.${cle}.modifier`, valeur);
const charme = { nom: "Majesté", mods: ["charisma", "leadership", "persuasion", "seduction"].map(k => comp("emp", k, 3)) };
export const MECANIQUES = {
  "cauchemars": { jet: R, versions: [{}, {}, { degats: "4d6", perce: true, note: "Les dégâts s’appliquent au réveil." }] },
  "illusions": { jet: "awareness", versions: [{}, {}, { degats: "4d6" }] },
  "telepathie": { jet: null, cout: 0, temps: "libre", versions: [{}, { jet: R, cout: 10, temps: "action" }, { cout: 15 }] },
  "regard": { jet: R, versions: [{}, {}, {}] },
  "murmure": { jet: C, versions: [{}, {}, {}] },
  "majeste": { jet: null, versions: [{ soi: charme }, { jet: R }, {}] },
  "terreur": { jet: R, versions: [{ soi: { nom: "Terreur", mods: [comp("will", "intimidation", 3)] } }, {}, { degats: "8d6", perce: true, note: "Dégâts seulement sur une cible déjà terrifiée." }] },
  "onde-psychique": { jet: R, temps: "round", versions: [{ statuts: ["staggered"] }, {}, { statuts: ["stunned"], degats: "4d6", perce: true }] },
  "visage-et-voix-voles": { jet: C, versions: [{}, {}, {}] },
  "memoire-du-sang": { jet: null, versions: [{}, {}, {}] },
  "drain-de-vitalite": { jet: R, cout: 0, versions: [{ drain: "2d6" }, { drain: "3d10" }, { drain: "3d10", degats: "2d6", perce: true, cout: 15 }] },
  "rage-de-sang": { jet: null, cout: 0, temps: "libre", versions: [{ soi: { nom: "Rage de sang", rage: 0 } }, { soi: { nom: "Rage de sang", rage: 1 } }, { cout: 0, soi: { nom: "Rage de sang", rage: 3, ignoreBlessures: true } }] },
  "cri": { jet: DEF, par: ["athletics", "melee"], temps: "round", versions: [{ degats: "3d6" }, { degats: "5d6", statuts: ["staggered"] }, { temps: "action", degats: "8d6", statuts: ["stunned"] }] },
  "bond": { jet: null, cout: 5, temps: "mouvement", versions: [{}, { cout: 10, temps: "round", griffes: 2, statuts: ["prone"], jet: DEF }, { cout: 15 }] },
  "pas-d-ombre": { jet: null, cout: 5, temps: "mouvement", versions: [{}, {}, { cout: 15, griffes: 1, jet: DEF }] },
  "corps-d-ombre": { jet: 16, versions: [{ soi: { nom: "Corps d’ombre", mods: [comp("dex", "stealth", 5)] } }, { soi: { nom: "Corps d’ombre", mods: [comp("dex", "stealth", 10)], intangible: true } }, {}] },
  "tombe-de-terre": { jet: null, versions: [{ soi: { nom: "Tombe de terre", gratuit: true } }, {}, { degats: "6d6", statuts: ["prone"], jet: DEF, par: ["athletics"], note: "Les dégâts ne concernent que l’ouverture du sol." }] },
  "sang-acide": { jet: DEF, par: ["dodge", "melee"], versions: [{ degats: "2d6", hasard: true }, { degats: "3d6", statuts: ["poisoned"] }, { degats: "6d6", hasard: false }] },
  "forme-de-guerre": { jet: null, temps: "round", versions: [
    { soi: { nom: "Forme de guerre", mods: [carac("ref", 1), carac("dex", 1), carac("spd", 1), carac("body", 2)] } },
    { soi: { nom: "Forme de guerre", mods: [carac("ref", 2), carac("dex", 2), carac("spd", 2), carac("body", 3)] } },
    { temps: "action", soi: { nom: "Forme de guerre", mods: [carac("ref", 4), carac("dex", 4), carac("spd", 4), carac("body", 4)], qualites: ["longReach", "crushingForce"] } }] },
  "renaissance-de-cendres": { jet: null, sdDefense: 16, par: ["athletics", "melee"], temps: "libre", versions: [{ degats: "3d6" }, { degats: "5d6" }, { degats: "8d6" }] },
  "commander-aux-vampires": { jet: R, versions: [{}, {}, {}] },
  "nuee": { jet: 16, versions: [{}, {}, { degats: "4d6", statuts: ["blinded"], par: ["athletics"] }] },
  "brouillard": { jet: 16, versions: [{}, {}, {}] },
  "blizzard": { jet: 16, versions: [{}, {}, {}] },
  "racines": { jet: DEF, par: ["athletics", "melee"], temps: "round", versions: [{ degats: "4d6" }, { degats: "6d6" }, { temps: "action" }] },
  "pestilence": { jet: 16, versions: [{}, {}, {}] },
  "malediction-de-la-faim": { jet: R, versions: [{}, {}, {}] },
  "fils-de-chair": { jet: null, versions: [{}, { jet: R }, {}] },
  "domaine": { jet: null, versions: [{}, {}, {}] },
  "hemomancie": { jet: null, cout: 0, temps: "libre", passif: true, versions: [{}, {}, { cout: 0 }] },
  /* Sorts de sang */
  "lame-de-sang": { sort: true, jet: null, soi: { nom: "Lame de sang", qualites: ["longReach"], rounds: "2d10" }, note: "Tant que la lame dure, les griffes portent plus loin (Long Reach) et comptent comme magiques." },
  "aiguilles": { sort: true, jet: DEF, par: ["dodge", "melee"], bouclierMagique: true, degats: "4d6", saignement: 50, hasard: true },
  "caillot": { sort: true, jet: null, temps: "libre", bouclier: 15, soi: { nom: "Caillot", caillot: true, rounds: 10 } },
  "entraves": { sort: true, jet: DEF, par: ["dodge"], bouclierMagique: true, statuts: ["restrained"], liberer: "physique" },
  "hemorragie": { sort: true, jet: R, degats: "3d6", perce: true, rendEND: true, sangRequis: true, saigne: true },
  "ebullition": { sort: true, jet: R, degats: "5d6", perce: true, statuts: ["nausea"], statutRounds: "1d6", sangRequis: true },
  "sceau-rouge": { sort: true, jet: R, note: "Le jet ne sert que contre une personne qui refuse le sceau." },
  "pluie-ecarlate": { sort: true, jet: R, temps: "round", degats: "2d6", perce: true, sangRequis: true, soi: { nom: "Pluie écarlate", gratuit: true, rounds: 5, rappel: "pluie-ecarlate" }, note: "Les cibles résistent et perdent leurs PS à chaque round." }
};
/** Réglages d'un don dans une version donnée (0, 1 ou 2), coût compris. */
export function mecanique(id, version = 0, v = VIDE) {
  const m = MECANIQUES[id];
  if (!m) return null;
  if (m.sort) {
    const s = SORTS.find(x => x.id === id), double = version >= 2 && m.degats;
    return { temps: "action", ...m, degats: double ? `(${m.degats})*2` : m.degats, cout: coutDon(s.cout, v) };
  }
  const { versions, ...base } = m, out = { temps: "action", ...base };
  let coutFixe = "cout" in base;
  for (let i = 0; i <= version; i++) { if ("cout" in versions[i]) coutFixe = true; Object.assign(out, versions[i]); }
  if (!coutFixe) out.cout = version >= 2 ? 15 : 10;
  out.cout = coutDon(out.cout, v);
  return out;
}
/** Compétences avec lesquelles la cible peut se défendre. */
export const defensesDe = m => m.par ?? (m.jet === DEF ? ["dodge", "athletics", "melee"] : typeof m.jet === "string" ? [m.jet] : []);

/** Deux dons en une action : le plus cher, plus 5 END. */
export const coutDevotion = (a, b, v) => Math.max(a, b) + coutDon(5, v);

/** Tirage au hasard comme dans le PDF : 1d6 pour la liste, puis 1d10. */
export function donAuHasard(d6, d10) { return DONS.find(d => d.liste === Math.ceil(d6 / 2) && d.de === d10); }
export function tirerDons(n, exclus = [], rng = Math.random) {
  const libres = DONS.filter(d => !exclus.includes(d.id)), out = [];
  while (out.length < n && libres.length) {
    const d = donAuHasard(1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 10)), i = libres.indexOf(d);
    if (i >= 0) out.push(libres.splice(i, 1)[0].id);
  }
  return out;
}
export const devotionsPossibles = ids => DEVOTIONS.filter(d => d.dons.every(x => ids.includes(x)));

/* ── Capacités actives ───────────────────────────────────────────────── */
export const FORMES = {
  brume: { nom: "Forme de brume", cle: "brume", stat: "will", sd: 16, cout: 10, parRound: 0, img: "icons/magic/air/fog-gas-smoke-dense-gray.webp" },
  chauveSouris: { nom: "Forme de chauve-souris", cle: "chauveSouris", stat: "body", sd: 18, cout: 10, parRound: 2, img: "icons/creatures/mammals/bat-giant-tattered-purple.webp" },
  invisible: { nom: "Invisibilité supérieure", cle: "invisible", stat: "dex", sd: 20, cout: 10, parRound: 5, img: "icons/magic/perception/silhouette-stealth-shadow.webp" }
};
/** Coût d'une forme : l'invisibilité devient gratuite au palier L'Invisible. */
export const coutForme = (f, v, champ) => f === "invisible" && v.ancien >= 7 ? 0 : FORMES[f][champ];
export const armureChauveSouris = v => v.chauveSouris + 2;
/** Chair souveraine : SD pour rester debout à 0 PS ou moins. */
export const sdDebout = ps => Math.max(10, 2 * Math.max(0, -ps));
