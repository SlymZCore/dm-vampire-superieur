/* Branche les règles du vampire sur le système : caractéristiques, maximums, étourdissement
 * à 0 END, récupération. Aucun fichier du système n'est modifié, et rien ne change pour
 * les acteurs qui ne sont pas des vampires supérieurs. */
import { PALIERS } from "./contenu.mjs";
import { ID, armureChauveSouris, bonusCaracteristiques, estProfession, facteurEND, facteurPS, niveaux } from "./regles.mjs";

/** EMP perdue pour toujours, d’après les paliers du PDF. */
export const perteEMP = v => PALIERS.reduce((s, p) => s + (v.ancien >= p.niveau ? -p.emp : 0), 0);
export const professionDe = actor => actor?.type === "character" ? actor.items?.find?.(estProfession) ?? null : null;
export const lire = actor => niveaux(professionDe(actor));
export const estVampire = actor => !!professionDe(actor);
/** Effets actifs posés par ce module. */
export const effetsActifs = actor => [...(actor?.effects ?? [])].filter(e => !e.disabled && e.flags?.[ID]);
export const forme = (actor, nom) => effetsActifs(actor).find(e => e.flags[ID].forme === nom) ?? null;

function enveloppe(proto, nom, fabrique) {
  let source = proto;
  while (source && !Object.hasOwn(source, nom)) source = Object.getPrototypeOf(source);
  const d = source ? Object.getOwnPropertyDescriptor(source, nom) : undefined;
  if (d?.get) Object.defineProperty(proto, nom, { configurable: true, get: fabrique(d.get) });
  else proto[nom] = fabrique(d?.value ?? function () {});
}

/** Avant les effets : les bonus s'ajoutent à ceux de la race et du reste. */
export function preparerBase(systeme) {
  const v = lire(systeme.parent);
  if (!v || !systeme.stats) return;
  const b = { ...bonusCaracteristiques(v), emp: -perteEMP(v) };
  for (const [k, n] of Object.entries(b)) if (n && systeme.stats[k]) systeme.stats[k].modifier = (Number(systeme.stats[k].modifier) || 0) + n;
}
/** Après les calculs du système : maximums, agonie, armure de chauve-souris. */
export function preparerDerive(systeme) {
  const actor = systeme.parent, v = lire(actor);
  if (!v) return;
  const ds = systeme.derivedStats;
  ds.hp.max *= facteurPS(v);
  ds.sta.max = (ds.sta.max + v.sang) * facteurEND(v);
  if (systeme.healthState) systeme.healthState.dying = false;       // jamais de jet de mort
  const bonus = forme(actor, "chauveSouris") ? armureChauveSouris(v) : 0;
  /* Le système n'accepte pas deux armes dans la même main, mais une mâchoire n'est pas une main secondaire (-3). */
  for (const it of actor.items ?? []) if (it.type === "weapon" && it.flags?.[ID]?.arme === "morsure" && it.system.slot === "left") it.system.slot = "right";
  for (const it of actor.items ?? []) if (it.type === "race") it.system.naturalArmorSP = (Number(it._source?.system?.naturalArmorSP) || 0) + bonus;
}

export function installer({ utiliser, avantAttaque, prevenir }) {
  const modele = CONFIG.Actor.dataModels.character.prototype, acteur = CONFIG.Actor.documentClass.prototype;
  enveloppe(modele, "prepareBaseData", orig => function (...a) { const r = orig.apply(this, a); preparerBase(this); return r; });
  enveloppe(modele, "prepareDerivedData", orig => function (...a) { const r = orig.apply(this, a); preparerDerive(this); return r; });
  /* À 0 END, un vampire est exsangue, pas étourdi. */
  enveloppe(acteur, "_stunned", orig => function () { return estVampire(this) ? false : orig.call(this); });
  enveloppe(acteur, "takeRecoveryAction", orig => function (...a) { if (estVampire(this)) { prevenir("L’action de récupération ne rend pas de sang à un vampire : il doit boire ou se reposer."); return null; } return orig.apply(this, a); });
  /* Le système redonne aussi de l'END avec le temps qui passe : pas à lui. */
  enveloppe(acteur, "recoverStamina", orig => function (...a) { return estVampire(this) ? Promise.resolve(Number(this.system.derivedStats.sta.value) || 0) : orig.apply(this, a); });
  enveloppe(acteur, "castSpell", orig => async function (item, ...a) { return item?.flags?.[ID] && !estProfession(item) ? utiliser(this, item, ...a) : orig.call(this, item, ...a); });
  enveloppe(acteur, "weaponAttack", orig => async function (arme, ...a) {
    if (!estVampire(this)) return orig.call(this, arme, ...a);
    const suite = await avantAttaque(this, arme);
    if (suite === false) return null;
    try { return await orig.call(this, arme, ...a); } finally { await suite?.(); }
  });
}
/** La fiche ne sait pas ranger la forme « don magique » : on ajoute nos groupes à l'onglet Magie. */
export function installerMagie(groupes) {
  const vus = new Set();
  for (const { cls } of Object.values(CONFIG.Actor.sheetClasses?.character ?? {})) {
    let p = cls?.prototype;
    while (p && !Object.hasOwn(p, "_prepareContext")) p = Object.getPrototypeOf(p);
    if (!p || vus.has(p)) continue;
    vus.add(p);
    const orig = p._prepareContext;
    p._prepareContext = async function (...a) {
      const ctx = await orig.apply(this, a);
      if (!estVampire(this.actor) || !Array.isArray(ctx?.magicGroups) || ctx.magicGroups.some(g => g.key === "dmv-dons")) return ctx;
      ctx.magicGroups.unshift(...groupes(this.actor)); ctx.hasMagic = ctx.magicGroups.some(g => g.items.length > 0);
      return ctx;
    };
  }
}
/** Le bouton Repos de la barre appelle `_applyHealing` sur la fiche. */
export function installerRepos(repos) {
  const vus = new Set();
  for (const { cls } of Object.values(CONFIG.Actor.sheetClasses?.character ?? {})) {
    let p = cls?.prototype;
    while (p && !Object.hasOwn(p, "_applyHealing")) p = Object.getPrototypeOf(p);
    if (!p || vus.has(p)) continue;
    vus.add(p);
    const orig = p._applyHealing;
    p._applyHealing = function (actor, opts) { return estVampire(actor) ? repos(actor) : orig.call(this, actor, opts); };
  }
}
