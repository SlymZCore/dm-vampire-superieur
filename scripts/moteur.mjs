/* Ce qui se passe en jeu : régénération, sang, morsure, états, dons.
 * Tout ce qui touche un autre acteur passe par le MJ actif. */
import { DONS, SORTS, DEVOTIONS } from "./contenu.mjs";
import * as R from "./regles.mjs";
import { ID, SYSTEME } from "./regles.mjs";
import { blocSort, champsArme, arme as creerArme, effet, ICONES } from "./objets.mjs";
import { effetsActifs, estVampire, forme, lire, professionDe } from "./correctifs.mjs";

const SOCKET = `module.${ID}`;
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
export const prevenir = (texte, type = "warn") => ui.notifications?.[type]?.(texte);
const systeme = chemin => import(foundry.utils.getRoute(`systems/${SYSTEME}/module/${chemin}`));
const alea = async formule => (await new Roll(formule).evaluate()).total;
export const pleineLune = () => game.settings.get(ID, "pleineLune");
const drapeau = (actor, cle) => actor.flags?.[ID]?.[cle];

/** Photographie de l'acteur, avec ses vrais maximums (le système les réduit quand il est blessé). */
export function situation(actor) {
  const v = lire(actor);
  if (!v) return null;
  const ds = actor.system.derivedStats, seuil = Number(actor.system.healthState?.woundThreshold) || 0, actifs = effetsActifs(actor).map(e => e.flags[ID]);
  const s = { v, seuil, ps: Number(ds.hp.value) || 0, end: Number(ds.sta.value) || 0, max: R.maxPS(seuil, v), maxEnd: R.maxEND(seuil, v), rec: Number(ds.rec) || 0,
    detruit: !!drapeau(actor, "detruit"), bloque: (drapeau(actor, "bloque")?.rounds ?? 0) !== 0, gratuit: actifs.some(f => f.gratuit) };
  return { ...s, etat: R.etatCorps(s.ps, s.max, seuil, s.detruit) };
}
export async function dire(actor, corps, { titre = "", boutons = [] } = {}) {
  const b = boutons.map(x => `<button type="button" data-dmv="${x.action}" data-acteur="${actor.uuid}" ${Object.entries(x.donnees ?? {}).map(([k, val]) => `data-${k}="${esc(val)}"`).join(" ")}>${esc(x.texte)}</button>`).join("");
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="dmv-carte">${titre ? `<h4>${esc(titre)}</h4>` : ""}${corps}${b ? `<div class="dmv-boutons">${b}</div>` : ""}</div>`, flags: { [ID]: { carte: true } } });
}
const maj = (actor, champs) => Object.keys(champs).length ? actor.update(champs) : null;
const PS = "system.derivedStats.hp.value", END = "system.derivedStats.sta.value";

/* ── Passage par le MJ ───────────────────────────────────────────────── */
export async function viaMJ(type, donnees) {
  if (game.user.isActiveGM) return executer({ type, ...donnees }, game.user);
  if (!game.users.activeGM) return prevenir("Un MJ doit être connecté pour toucher une autre créature.");
  game.socket.emit(SOCKET, { type, ...donnees, userId: game.user.id });
}
export async function recevoir(message) {
  if (!game.user.isActiveGM) return;
  const user = game.users.get(message.userId), source = await fromUuid(message.source);
  if (!user || !source || !estVampire(source) || !source.testUserPermission(user, "OWNER")) return console.warn(`${ID} | demande refusée`, message);
  return executer(message, user);
}
async function executer(m) {
  const cible = await fromUuid(m.cible);
  if (!cible) return;
  if (m.type === "degats") return (await systeme("setup/socketHook.mjs")).emitApplyDamage({ targetUuid: cible.uuid, sourceActorUuid: m.source, ...m.payload });
  if (m.type === "statut") {
    await (await systeme("setup/socketHook.mjs")).emitApplyStatus({ targetUuid: cible.uuid, statusId: m.statut, action: "apply", sourceActorUuid: m.source });
    if (m.rounds > 0) await [...(cible.effects ?? [])].filter(e => e.statuses?.has(m.statut)).at(-1)?.update({ duration: { value: m.rounds * R.ROUND, units: "seconds" } });
    return;
  }
  if (m.type === "end") return cible.update({ [END]: Math.max(0, (Number(cible.system.derivedStats?.sta?.value) || 0) - Math.max(0, m.quantite)) });
}

/* ── Sang ────────────────────────────────────────────────────────────── */
export async function payer(actor, cout, { enPS = false } = {}) {
  const s = situation(actor);
  if (cout <= 0) return true;
  if (s.end >= cout) { await actor.update({ [END]: s.end - cout }); return true; }
  if (enPS && s.ps > 0) { await actor.update({ [END]: 0, [PS]: s.ps - (cout - s.end) }); return true; }
  prevenir(`${actor.name} n’a plus assez de sang : ${cout} END nécessaires, ${s.end} disponibles.`);
  return false;
}
export async function gagnerSang(actor, n) { const s = situation(actor); await actor.update({ [END]: Math.min(s.maxEnd, s.end + n) }); return Math.min(s.maxEnd, s.end + n) - s.end; }

/** De quelle victime s'agit-il ? Modifiable à la main dans le panneau. */
export function typeVictime(cible) {
  if (cible?.type === "monster") {
    const c = String(cible.system?.category ?? "").toLowerCase();
    if (["specter", "elementa"].includes(c)) return "exsangue";
    if (c === "vampire") return "mage";
    if (c === "humanoid") return Number(cible.system?.derivedStats?.vigor) > 0 ? "mage" : "humain";
    return "bete";
  }
  const metier = cible?.items?.find?.(i => i.type === "profession")?.name ?? "";
  if (estVampire(cible) || cible?.items?.some?.(i => i.type === "race" && i.system?.creatureType === "vampire") || /mage|magicien|sorceleur|witcher/i.test(metier)) return "mage";
  return "humain";
}
export async function boire(actor, cible, { victime = null, source = "morsure" } = {}) {
  const s = situation(actor), type = victime ?? typeVictime(cible), { mult, nom } = R.VICTIMES[type];
  if (!mult) return dire(actor, `<p>${esc(cible?.name ?? "La cible")} n’a pas de sang.</p>`, { titre: "Boire" });
  if (s.bloque && drapeau(actor, "bloque")?.raison === "Sang noir") return dire(actor, "<p>Le Sang noir l’empêche de gagner de l’END.</p>", { titre: "Boire" });
  const bu = await alea(R.armes(s.v.sang).sangBu), t = game.time.worldTime, anciennes = (drapeau(actor, "gorgees") ?? []).filter(g => t - g.t < R.HEURE), avant = R.busDansLHeure(anciennes, t);
  if (cible) await viaMJ("degats", { source: actor.uuid, cible: cible.uuid, payload: { weaponDamage: bu, directHp: true } });
  const gagne = await gagnerSang(actor, bu * mult), total = avant + bu, ivre = total > R.IVRESSE;
  await actor.update({ [`flags.${ID}.gorgees`]: [...anciennes, { t, n: bu }] });
  if (ivre && !actor.statuses.has("intoxicated")) { await actor.toggleStatusEffect("intoxicated", { active: true }); await actor.update({ [`flags.${ID}.ivreJusqua`]: t + R.HEURE }); }
  return dire(actor, `<p>${esc(actor.name)} boit <strong>${bu} PS</strong>${cible ? ` à ${esc(cible.name)}` : ""} (${nom.toLowerCase()}, x${mult}) : <strong>+${gagne} END</strong>.</p><p>${total} PS bus en une heure${ivre ? " : <strong>ivre</strong> pendant l’heure qui vient" : `, ivresse au-delà de ${R.IVRESSE}`}.</p>`, { titre: source === "proie" ? "Boire une proie immobilisée" : "Boire" });
}

/* ── Armes naturelles : elles suivent le niveau ──────────────────────── */
export async function accorderArmes(actor, { creer = true } = {}) {
  const v = lire(actor);
  if (!v) return;
  const actifs = effetsActifs(actor).map(e => e.flags[ID]), options = { rage: Math.max(0, ...actifs.map(f => f.rage ?? 0)), imparable: !!drapeau(actor, "imparable"), qualites: actifs.flatMap(f => f.qualites ?? []) };
  const nouvelles = [], changees = [];
  for (const sorte of ["griffes", "morsure"]) {
    const it = actor.items.find(i => i.type === "weapon" && i.flags?.[ID]?.arme === sorte), c = champsArme(sorte, v.sang, options);
    if (!it) { if (creer) { const d = creerArme(sorte, v.sang); Object.assign(d.system, c); nouvelles.push(d); } continue; }
    const src = it._source?.system ?? it.system;
    if (src.damage !== c.damage || JSON.stringify(src.qualities) !== JSON.stringify(c.qualities) || src.qualityValues?.bleeding !== c.qualityValues.bleeding) changees.push({ _id: it.id, "system.damage": c.damage, "system.qualities": c.qualities, "system.qualityValues": c.qualityValues });
  }
  if (nouvelles.length) await actor.createEmbeddedDocuments("Item", nouvelles);
  if (changees.length) await actor.updateEmbeddedDocuments("Item", changees);
}

/* ── États ───────────────────────────────────────────────────────────── */
export const EFFET_EXSANGUE = () => effet("Exsangue", { img: "icons/svg/blood.svg", transfer: false, description: "<p>0 END : -2 à toutes les actions. Près d’une plaie ouverte, Résistance à la contrainte SD 16 ou il se jette dessus.</p>", statut: { id: "dmv-exsangue", description: "Exsangue : -2 à toutes les actions.", mods: { roll: { all: -2 } } }, drapeaux: { exsangue: true } });
async function basculer(actor, cle, voulu, donnees) {
  const e = effetsActifs(actor).find(x => x.flags[ID][cle]);
  if (voulu && !e) await actor.createEmbeddedDocuments("ActiveEffect", [donnees()]);
  if (!voulu && e) await e.delete();
}
/** Après un changement de PS ou d'END, chez l'auteur du changement. */
export async function suivreEtats(actor) {
  const s = situation(actor);
  if (!s || s.max <= 0) return;
  await basculer(actor, "exsangue", s.end <= 0 && !s.detruit, EFFET_EXSANGUE);
  if (s.etat === "detruit" && !s.detruit) return detruire(actor);
  const bas = s.ps <= 0, debout = effetsActifs(actor).find(e => e.flags[ID].debout), ko = actor.statuses.has("unconscious");
  if (!bas) { if (debout) await debout.delete(); if (ko && drapeau(actor, "ko")) { await actor.update({ [`flags.${ID}.ko`]: false }); await actor.toggleStatusEffect("unconscious", { active: false }); } return; }
  if (!ko && !debout && !s.detruit) {
    await actor.update({ [`flags.${ID}.ko`]: true }); await actor.toggleStatusEffect("unconscious", { active: true }); await finirRepas(actor);
    await dire(actor, `<p>${esc(actor.name)} s’effondre, inconscient. Il ne meurt pas : sa régénération coûte ${R.coutRegeneration("gisant", s.v)} END par round.</p>`, { titre: "Gisant", boutons: s.v.chair ? [{ action: "debout", texte: `Rester debout (SD ${R.sdDebout(s.ps)})` }] : [] });
  }
}
export async function resterDebout(actor) {
  const s = situation(actor), dc = R.sdDebout(s.ps), jet = await actor.rollProfessionSkill({ skillName: "Chair souveraine", stat: "body", level: s.v.chair }, { dc });
  if (!jet || jet.total < dc) return dire(actor, "<p>Son corps ne suit plus.</p>", { titre: "Chair souveraine" });
  await actor.createEmbeddedDocuments("ActiveEffect", [effet("Debout malgré tout", { img: ICONES.race, transfer: false, description: "<p>Il agit comme s’il était seulement sous son seuil de blessure. Chaque nouvelle blessure exige un autre jet.</p>", drapeaux: { debout: true } })]);
  await actor.update({ [`flags.${ID}.ko`]: false }); await actor.toggleStatusEffect("unconscious", { active: false });
}
export async function detruire(actor) {
  const s = situation(actor), semaines = R.semainesRetour(s.ps, s.v);
  await finirRepas(actor);
  for (const e of effetsActifs(actor)) await e.delete();
  await actor.update({ [END]: 0, [`flags.${ID}.detruit`]: { depuis: game.time.worldTime, semaines }, [`flags.${ID}.ko`]: false });
  await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  await dire(actor, `<p>Son corps est détruit et il perd tout son sang. Il reviendra dans <strong>${semaines} semaine${semaines > 1 ? "s" : ""}</strong>, avec 1 PS et 0 END. Chaque personne saignée sur ses restes retire une semaine.</p>`, { titre: "Détruit" });
}
export async function retirerSemaine(actor) {
  const d = drapeau(actor, "detruit"); if (!d) return;
  if (d.semaines <= 1) return revenir(actor);
  await actor.update({ [`flags.${ID}.detruit.semaines`]: d.semaines - 1 });
}
export async function revenir(actor) {
  await actor.update({ [`flags.${ID}.detruit`]: null, [PS]: 1, [END]: 0 });
  await actor.toggleStatusEffect("dead", { active: false });
  await dire(actor, "<p>Il revient à la vie, avec 1 PS et 0 END. Il a soif.</p>", { titre: "Retour de la tombe" });
}

/* ── Le round du vampire ─────────────────────────────────────────────── */
export async function debutDeTour(actor, cle) {
  if (cle && drapeau(actor, "tour") === cle) return;                 // une seule fois par round
  const s = situation(actor), champs = cle ? { [`flags.${ID}.tour`]: cle } : {}, lignes = [], r = R.unRound(s);
  let { ps, end } = r;
  if (r.gain) lignes.push(`Régénère <strong>${r.gain} PS</strong>${r.cout ? ` pour ${r.cout} END` : ""} (${R.NOMS_ETATS[r.etat].toLowerCase()}).`);
  if (r.aSec) lignes.push(`Pas assez de sang pour régénérer (${R.coutRegeneration(r.etat, s.v, s.gratuit)} END).`);
  const b = drapeau(actor, "bloque");
  if (b?.rounds > 0) { champs[`flags.${ID}.bloque`] = b.rounds > 1 ? { ...b, rounds: b.rounds - 1 } : null; lignes.push(`Régénération bloquée : ${esc(b.raison)} (${b.rounds} round${b.rounds > 1 ? "s" : ""}).`); }
  if (b?.raison === "Sang noir") { ps -= 3; lignes.push("Le Sang noir lui coûte 3 PS. Résilience SD 20 pour s’en défaire."); }
  /* Formes et effets limités dans le temps */
  for (const e of effetsActifs(actor)) {
    const f = e.flags[ID], cout = f.forme ? R.coutForme(f.forme, s.v, "parRound") : 0;
    if (cout > end) { lignes.push(`${esc(e.name)} prend fin, faute de sang.`); await finirForme(actor, e); continue; }
    if (cout) { end -= cout; lignes.push(`${esc(e.name)} : ${cout} END.`); }
    if (f.rounds > 0) { if (f.rounds === 1) { lignes.push(`${esc(e.name)} prend fin.`); await finirForme(actor, e); } else await e.update({ [`flags.${ID}.rounds`]: f.rounds - 1 }); }
  }
  if (ps !== s.ps) champs[PS] = ps;
  if (end !== s.end) champs[END] = end;
  await maj(actor, champs);
  /* Blessures critiques : quelques rounds avant de se stabiliser */
  for (const w of actor.items.filter(i => i.type === "criticalWound" && i.system.state === "unstabilized")) {
    const n = (w.flags?.[ID]?.rounds ?? 0) + 1, info = R.blessure(w.system.criticalLevel);
    if (n >= info.stabilisation) { await w.update({ "system.state": "stabilized", [`flags.${ID}.rounds`]: n }); lignes.push(`${esc(w.name)} se stabilise.`); }
    else await w.update({ [`flags.${ID}.rounds`]: n });
  }
  const peut = R.sursaut({ ...s, ps, end });
  const rappels = effetsActifs(actor).map(e => e.flags[ID]).filter(f => f.rappel).flatMap(f => boutonsDon(actor, f.rappel, R.mecanique(f.rappel, f.version ?? 0, s.v), f.total ?? null).map(b => ({ ...b, texte: `${SORTS.find(x => x.id === f.rappel).nom}, ${b.texte}` })));
  if (lignes.length || peut || rappels.length) await dire(actor, `<ul>${lignes.map(l => `<li>${l}</li>`).join("")}</ul>`, { titre: `Sang : ${end} / ${s.maxEnd}`, boutons: [...rappels, ...(peut && ps < s.max ? [{ action: "sursaut", texte: `Sursaut (jusqu’à ${peut} END)` }] : []), { action: "panneau", texte: "Panneau du sang" }] });
  await continuerRepas(actor);
}
export async function sursauter(actor, voulu) {
  const s = situation(actor), n = R.sursaut(s, voulu);
  if (!n) return prevenir("Pas de sursaut possible dans cet état.");
  await actor.update({ [PS]: s.ps + n, [END]: s.end - n });
  return dire(actor, `<p>Brûle <strong>${n} END</strong> et récupère <strong>${n} PS</strong>.</p>`, { titre: "Sursaut" });
}
/** Hors combat : régénère, en payant seulement si on le demande. */
export async function regenerer(actor, { payer: ok = true, rounds = 9999 } = {}) {
  const s = situation(actor), r = R.plusieursRounds(s, rounds, { payer: ok });
  if (r.ps === s.ps) return false;
  await actor.update({ [PS]: r.ps, ...(r.end !== s.end ? { [END]: r.end } : {}) });
  return { ps: r.ps - s.ps, end: s.end - r.end };
}
export async function repos(actor) {
  const s = situation(actor);
  if (s.detruit) return prevenir("Son corps est détruit : il doit attendre son retour.");
  const gain = s.v.ancien >= 1 ? s.rec * 8 : Math.floor(s.rec / 2) * (pleineLune() ? 2 : 1), end = Math.min(s.maxEnd, s.end + gain), r = R.plusieursRounds({ ...s, end }, 9600);
  await actor.update({ [PS]: r.ps, [END]: r.end });
  return dire(actor, `<p>Une nuit de repos : <strong>+${end - s.end} END</strong>${r.ps > s.ps ? `, puis +${r.ps - s.ps} PS${end > r.end ? ` pour ${end - r.end} END` : ""}` : ""}. Réserve : ${r.end} / ${s.maxEnd}.</p>`, { titre: "Repos du vampire" });
}

/* ── Blessures critiques ─────────────────────────────────────────────── */
export async function fermerBlessure(actor, id) {
  const w = actor.items.get(id); if (!w) return;
  const i = R.blessure(w.system.criticalLevel);
  if (!(await payer(actor, i.cout))) return;
  await w.delete();
  return dire(actor, `<p>${esc(w.name)} se referme pour ${i.cout} END.</p>`, { titre: "Blessure critique" });
}
/** Guérison naturelle, une blessure à la fois, de la plus légère à la plus grave. */
export async function avancerBlessures(actor, maintenant) {
  const v = lire(actor), w = actor.items.filter(i => i.type === "criticalWound" && i.system.state !== "unstabilized").sort((a, b) => R.blessure(a.system.criticalLevel).rang - R.blessure(b.system.criticalLevel).rang)[0];
  if (!w) return;
  const depuis = w.flags?.[ID]?.depuis;
  if (depuis == null) return w.update({ [`flags.${ID}.depuis`]: maintenant });
  if (maintenant - depuis >= R.delaiGuerison(w.system.criticalLevel, v)) { await w.delete(); await dire(actor, `<p>${esc(w.name)} est guérie.</p>`, { titre: "Blessure critique" }); }
}
/** Le temps du monde avance : régénération gratuite, ivresse, blessures, retour. */
export async function tempsPasse(actor, maintenant, ecoule) {
  const d = drapeau(actor, "detruit");
  if (d) { if (maintenant - d.depuis >= d.semaines * 7 * R.JOUR) await revenir(actor); return; }
  const ivre = drapeau(actor, "ivreJusqua");
  if (ivre && maintenant >= ivre) { await actor.update({ [`flags.${ID}.ivreJusqua`]: null }); await actor.toggleStatusEffect("intoxicated", { active: false }); }
  await avancerBlessures(actor, maintenant);
  const s = situation(actor), rounds = Math.floor(ecoule / R.ROUND);
  if (rounds > 0 && s.ps < s.max) await regenerer(actor, { payer: false, rounds });
  if (s.v.ancien >= 1 && ecoule >= R.HEURE && s.end < s.maxEnd) await gagnerSang(actor, s.rec * Math.floor(ecoule / R.HEURE));
}

/* ── Morsure ─────────────────────────────────────────────────────────── */
const TOUCHE = /wdm-attack-applied-hp">\s*[−-]\s*(\d+)/g;
export const degatsInfliges = contenu => [...String(contenu ?? "").matchAll(TOUCHE)].reduce((s, m) => s + Number(m[1]), 0);
/** Une attaque de morsure qui blesse fait boire, une fois. */
export async function suivreAttaque(message) {
  const f = message.flags?.[SYSTEME] ?? {}, uuid = f.attackWeaponUuid || f.damageAppliedParams?.weaponUuid || message.system?.weaponUuid;   // le système range tout dans ses drapeaux
  if (!uuid || message.flags?.[ID]?.bu || !degatsInfliges(message.content)) return;
  const w = await fromUuid(uuid);
  if (w?.flags?.[ID]?.arme !== "morsure" || !estVampire(w.actor)) return;
  await message.setFlag(ID, "bu", true);
  const touche = f.defenderUuid || f.damageAppliedParams?.targetUuids?.[0] || message.system?.targetUuid, cible = touche ? await fromUuid(touche) : null;
  return boire(w.actor, cible?.actor ?? cible);
}
const cleActeur = async actor => (await systeme("mechanics/holdLink.mjs")).normalizedActorUuid(actor);
export async function proieDe(actor) {
  const { getHoldsSync } = await systeme("mechanics/holdRegistry.mjs"), moi = await cleActeur(actor);
  const p = getHoldsSync(moi).find(x => x.holderUuid === moi && /pin/i.test(x.kind));
  return p ? fromUuid(p.targetUuid) : null;
}
export async function proposerMorsure(victime) {
  const { getHoldsSync } = await systeme("mechanics/holdRegistry.mjs"), cle = await cleActeur(victime);
  for (const p of getHoldsSync(cle).filter(x => x.targetUuid === cle && /pin/i.test(x.kind))) {
    const vamp = await fromUuid(p.holderUuid);
    if (vamp && estVampire(vamp)) await dire(vamp, `<p>${esc(victime.name)} est immobilisé : ${esc(vamp.name)} peut le mordre aussitôt, sans jet ni action.</p>`, { titre: "Morsure gratuite", boutons: [{ action: "proie", texte: "Mordre et boire", donnees: { cible: victime.uuid } }] });
  }
}
export async function mordreProie(actor, cible) {
  const v = lire(actor), a = champsArme("morsure", v.sang), degats = await alea(a.damage), w = actor.items.find(i => i.flags?.[ID]?.arme === "morsure");
  await viaMJ("degats", { source: actor.uuid, cible: cible.uuid, payload: { weaponDamage: degats, damageTypes: ["piercing"], locationKey: "torso", qualities: a.qualities, qualityValues: a.qualityValues, weaponUuid: w?.uuid ?? "", sourceLabel: "Morsure" } });
  await boire(actor, cible, { source: "proie" });
  await finirRepas(actor);
  await actor.createEmbeddedDocuments("ActiveEffect", [effet("Boit sa proie", { img: ICONES.morsure, transfer: false, description: "<p>Ni attaque, ni don, -3 en défense. Il boit de nouveau au début de chacun de ses tours.</p>", statut: { id: "dmv-boit", description: "Occupé à boire : -3 en défense.", mods: { roll: { defense: -3 } } }, drapeaux: { boit: cible.uuid } })]);
}
export const repas = actor => effetsActifs(actor).find(e => e.flags[ID].boit) ?? null;
export async function finirRepas(actor) { await repas(actor)?.delete(); }
async function continuerRepas(actor) {
  const e = repas(actor);
  if (!e) return;
  const proie = await proieDe(actor);
  if (!proie) { await finirRepas(actor); return dire(actor, "<p>Sa proie s’est libérée : il cesse de boire.</p>", { titre: "Boire" }); }
  await boire(actor, proie, { source: "proie" });
}

/* ── Capacités ───────────────────────────────────────────────────────── */
const jetCapacite = (actor, nom, stat, level, dc = null) => actor.rollProfessionSkill({ skillName: nom, stat, level }, { dc, situational: 0 });
export async function finirForme(actor, e) {
  const portees = e.flags[ID].armures ?? [], existe = actor.effects.get(e.id);
  if (existe && e.flags[ID].caillot) await actor.update({ "system.derivedStats.shield": Math.max(0, (Number(actor.system.derivedStats.shield) || 0) - 15) });
  if (existe) await e.delete();
  const remettre = portees.filter(id => actor.items.get(id)).map(id => ({ _id: id, "system.equipped": true }));
  if (remettre.length) await actor.updateEmbeddedDocuments("Item", remettre);
}
export async function prendreForme(actor, nom, { defense = false } = {}) {
  const f = R.FORMES[nom], v = lire(actor), actif = forme(actor, nom);
  if (actif) return finirForme(actor, actif);
  if (!v[f.cle]) return prevenir(`Aucun niveau en ${f.nom}.`);
  if (drapeau(actor, "bloque")?.raison === "Poussière de lune" && nom !== "invisible") return prevenir("La Poussière de lune bloque ses formes.");
  if (nom === "invisible" && forme(actor, "chauveSouris")) return prevenir("Impossible sous forme de chauve-souris.");
  if (!(await payer(actor, R.coutForme(nom, v, "cout")))) return;
  const jet = await jetCapacite(actor, f.nom, f.stat, v[f.cle], defense ? null : f.sd);
  if (!jet) return;
  if (defense) return dire(actor, `<p>Le coup passe au travers si ce jet (<strong>${jet.total}</strong>) dépasse l’attaque. Seules les attaques physiques sont évitées.</p>`, { titre: "Forme de brume en défense", boutons: [{ action: "brume", texte: "L’attaque est évitée : devenir brume" }] });
  if (jet.total < f.sd) return;
  return poserForme(actor, nom);
}
export async function poserForme(actor, nom) {
  const f = R.FORMES[nom], v = lire(actor), d = { forme: nom };
  if (nom === "chauveSouris") { if (forme(actor, "invisible")) await finirForme(actor, forme(actor, "invisible")); d.armures = actor.items.filter(i => i.type === "armor" && i.system.equipped && i.system.armorType !== "clothes").map(i => i.id); if (d.armures.length) await actor.updateEmbeddedDocuments("Item", d.armures.map(_id => ({ _id, "system.equipped": false }))); }
  if (nom === "brume") Object.assign(d, { rounds: v.brume, intangible: true });
  const invisible = nom === "invisible" ? { mods: [{ cible: "system.skills.dex.stealth.modifier", valeur: 10 }], statut: { id: "dmv-invisible", description: "Invisible : +5 en attaque et en défense, +3 contre qui l’a repéré.", mods: { roll: { attack: 5, defense: 5 } } } } : {};
  const textes = { brume: "<p>Intangible : les attaques physiques, le saignement et le poison ne l’atteignent plus. Cesse s’il attaque.</p>", chauveSouris: `<p>Vole de sa VIT, bras libres. PA ${R.armureChauveSouris(v)} partout, à la place de l’armure. S’il est étourdi en vol, il tombe.</p>`, invisible: "<p>+10 en Furtivité, +5 en attaque et en défense. Tout coup reçu y met fin.</p>" };
  await actor.createEmbeddedDocuments("ActiveEffect", [effet(f.nom, { img: f.img, transfer: false, description: textes[nom], drapeaux: d, ...invisible })]);
}
export async function celerite(actor, adversaire) {
  const v = lire(actor), cle = game.combat?.started ? `${game.combat.id}:${game.combat.round}` : null;
  if (!v.celerite) return prevenir("Aucun niveau en Célérité.");
  if (!adversaire) return prevenir("Cible d’abord un adversaire.");
  if (cle && drapeau(actor, "celerite") === cle) return prevenir("Célérité a déjà servi ce round.");
  if (!(await payer(actor, R.coutDon(10, { ancien: 0 })))) return;
  const dc = 3 * (Number(adversaire.system.stats?.ref?.value) || 1), jet = await jetCapacite(actor, "Célérité", "ref", v.celerite, dc);
  await actor.update({ [`flags.${ID}.celerite`]: cle });
  if (!jet || jet.total < dc) return;
  await actor.update({ "system.combatRound.actionUsed": false, "system.combatRound.actionLabel": "", "system.combatRound.fullRound": false, "system.combatRound.fullRoundLabel": "", "system.combatRound.movementUsed": false, "system.combatRound.movementMeters": 0 });
  return dire(actor, `<p>Il agit de nouveau : une attaque contre ${esc(adversaire.name)}, un don ou un déplacement.</p>`, { titre: "Célérité" });
}
export async function basculerImparable(actor) {
  const actif = !!drapeau(actor, "imparable");
  if (!actif && !lire(actor).corps) return prevenir("Aucun niveau en Corps surnaturel.");
  await actor.update({ [`flags.${ID}.imparable`]: !actif });
  await accorderArmes(actor, { creer: false });
}
/** Avant une attaque : refuse s'il boit, fait payer l'attaque imparable, met fin à la brume. */
export async function avantAttaque(actor, arme) {
  if (repas(actor)) { prevenir(`${actor.name} est occupé à boire : il ne peut pas attaquer.`); return false; }
  if (situation(actor)?.detruit) return false;
  const brume = forme(actor, "brume"); if (brume) await finirForme(actor, brume);
  if (!drapeau(actor, "imparable") || !arme?.flags?.[ID]?.arme) return null;
  if (!(await payer(actor, 5))) { await basculerImparable(actor); return false; }
  return () => basculerImparable(actor);
}
/** Un coup reçu révèle le vampire invisible, sauf au palier L'Invisible. */
export async function coupRecu(actor) {
  const e = forme(actor, "invisible");
  if (e && lire(actor).ancien < 7) { await finirForme(actor, e); await dire(actor, "<p>Le coup le révèle.</p>", { titre: "Invisibilité supérieure" }); }
}
export const masque = (actor, sd, texte) => jetCapacite(actor, `Masque : ${texte}`, "will", R.niveauDon(lire(actor), pleineLune()), sd);

/* ── Dons ────────────────────────────────────────────────────────────── */
const cleDon = item => { const f = item.flags?.[ID] ?? {}; return f.don ?? f.sort ?? null; };
export const donsDe = actor => actor.items.filter(i => i.type === "spell" && i.flags?.[ID]?.don);
export const sortsDe = actor => actor.items.filter(i => i.type === "spell" && i.flags?.[ID]?.sort);
export const devotionsDe = actor => actor.items.filter(i => i.type === "spell" && i.flags?.[ID]?.devotion);
export const versionItem = (actor, item) => {
  const v = lire(actor);
  if (item.flags?.[ID]?.sort) { const h = donsDe(actor).find(i => i.flags[ID].don === "hemomancie"); return R.versionDon(v, h?.flags[ID].primordial); }
  return R.versionDon(v, item.flags?.[ID]?.primordial);
};
export function fiche(actor, item) { const id = cleDon(item); return id ? { id, version: versionItem(actor, item), m: R.mecanique(id, versionItem(actor, item), lire(actor)) } : null; }
const texteDon = (id, version) => { const d = DONS.find(x => x.id === id); return d ? d.textes.slice(0, version + 1).map((t, i) => `<p class="${i === version ? "" : "dmv-avant"}"><strong>${["Ordinaire", "Ancien", "Primordial"][i]}.</strong> ${t}</p>`).join("") : blocSort(SORTS.find(x => x.id === id)); };

/** Dons, sorts de sang et dévotions, présentés comme les autres groupes de l'onglet Magie. */
export function groupesMagie(actor) {
  const epingles = new Set(actor.flags?.[SYSTEME]?.pinnedSpells ?? []), nomDon = id => DONS.find(d => d.id === id)?.nom ?? id;
  const lignes = (l, meta) => l.map(i => ({ ...i.toObject(), id: i.id, meta: meta(i), pinned: epingles.has(i.id) })).sort((a, b) => a.name.localeCompare(b.name));
  const cout = f => f.m.passif ? "" : `${f.m.cout} END · `, dons = lignes(donsDe(actor), i => { const f = fiche(actor, i); return `${cout(f)}${R.VERSIONS[f.version]}`; }), listes = [...new Map(DONS.map(d => [d.liste, d.titre]))];
  const sorts = lignes(sortsDe(actor), i => { const s = SORTS.find(x => x.id === i.flags[ID].sort); return `${s.cout} END · ${s.portee}`; }), dev = lignes(devotionsDe(actor), i => DEVOTIONS.find(d => d.id === i.flags[ID].devotion).dons.map(nomDon).join(" + "));
  const parListe = listes.map(([n, titre]) => ({ label: titre, items: dons.filter(i => DONS.find(d => d.id === i.flags[ID].don)?.liste === n) })).filter(t => t.items.length), seul = items => [{ label: null, items }];
  return [{ key: "dmv-dons", label: "Dons du sang", items: dons, tiers: parListe }, { key: "dmv-sorts", label: "Sorts de sang", items: sorts, tiers: seul(sorts) }, { key: "dmv-devotions", label: "Dévotions", items: dev, tiers: seul(dev) }];
}

function boutonsDon(actor, id, m, total, cible = null) {
  const b = [];
  const seuil = m.sdDefense ? m.sdDefense - 1 : total;                 // un SD se bat en l'égalant, un jet en le dépassant
  if (seuil !== null) for (const k of R.defensesDe(m)) b.push({ action: "resister", texte: `${R.NOMS_DEFENSES[k]} (${m.sdDefense ? `SD ${m.sdDefense}` : `plus de ${total}`})`, donnees: { competence: k, total: seuil } });
  if (seuil !== null && m.liberer) b.push({ action: "resister", texte: `Se libérer : ${R.NOMS_DEFENSES[m.liberer]} (plus de ${total})`, donnees: { competence: m.liberer, total: seuil, liberer: "restrained" } });
  const formule = m.griffes ? (m.griffes === 2 ? `(${champsArme("griffes", lire(actor).sang).damage})*2` : champsArme("griffes", lire(actor).sang).damage) : m.degats;
  if (formule || m.statuts?.length || m.drain) b.push({ action: "effets", texte: `Appliquer aux cibles${formule || m.drain ? ` : ${[formule, m.drain && `${m.drain} END`].filter(Boolean).join(" et ")}` : ""}`, donnees: { don: id, formule: formule ?? "", perce: m.perce ? 1 : "", statuts: (m.statuts ?? []).join(","), drain: m.drain ?? "", saignement: m.saignement ?? "", hasard: m.hasard ? 1 : "", duree: m.statutRounds ?? "", rend: m.rendEND ? 1 : "", sang: m.sangRequis ? 1 : "", saigne: m.saigne ? 1 : "", cible: cible?.uuid ?? "" } });
  return b;
}
async function effetsSurSoi(actor, item, m, total = null, version = 0) {
  if (m.bouclier) {                                                     // un nouveau Caillot remplace le précédent
    const ancien = effetsActifs(actor).find(e => e.flags[ID].caillot); if (ancien) await finirForme(actor, ancien);
    await actor.update({ "system.derivedStats.shield": (Number(actor.system.derivedStats.shield) || 0) + m.bouclier });
  }
  if (!m.soi) return;
  const { nom, mods = [], ignoreBlessures, ...drapeaux } = m.soi;
  if (typeof drapeaux.rounds === "string") drapeaux.rounds = await alea(drapeaux.rounds);
  if (drapeaux.rappel) Object.assign(drapeaux, { total, version });      // les cibles y résistent à chaque round
  const ancien = effetsActifs(actor).find(e => e.flags[ID].soi === item.id);
  if (ancien) await ancien.delete();
  await actor.createEmbeddedDocuments("ActiveEffect", [effet(nom, { img: item.img, transfer: false, mods, autres: ignoreBlessures ? [{ type: "suppress", what: "wound" }] : [], drapeaux: { ...drapeaux, soi: item.id } })]);
}
/** Point d'entrée unique : onglet Magie, barre de combat et panneau passent par ici. */
const enCours = new Set();                                              // un jet dure quelques secondes : pas de double paiement
export async function utiliser(actor, item, options = {}) {
  if (enCours.has(actor.uuid)) return null;
  enCours.add(actor.uuid);
  try { return await jouer(actor, item, options); } finally { enCours.delete(actor.uuid); }
}
async function jouer(actor, item, { forceTarget = null } = {}) {
  if (!estVampire(actor)) { prevenir("Réservé aux vampires supérieurs."); return null; }
  if (repas(actor)) { prevenir(`${actor.name} est occupé à boire : il ne peut pas utiliser de don.`); return null; }
  const dev = item.flags[ID].devotion;
  if (dev) return utiliserDevotion(actor, DEVOTIONS.find(d => d.id === dev).dons.map(id => donsDe(actor).find(i => i.flags[ID].don === id)), item);
  const { id, version, m } = fiche(actor, item), actif = m.soi && !m.bouclier && effetsActifs(actor).find(e => e.flags[ID].soi === item.id);
  if (actif) { await actif.delete(); prevenir(`${item.name} prend fin.`, "info"); return null; }
  if (m.passif) return dire(actor, texteDon(id, version), { titre: item.name }) && null;
  if (!(await payer(actor, m.cout, { enPS: !!m.sort }))) return null;
  const v = lire(actor), jet = m.jet !== null ? await jetCapacite(actor, item.name, "will", R.niveauDon(v, pleineLune()), typeof m.jet === "number" ? m.jet : null) : null;
  if (m.jet !== null && !jet) return null;
  const reussi = typeof m.jet !== "number" || jet.total >= m.jet;
  if (reussi) await effetsSurSoi(actor, item, m, jet?.total ?? null, version);
  await dire(actor, `${reussi ? texteDon(id, version) : "<p>Le don échoue.</p>"}${m.bouclierMagique ? "<p><em>Un Bouclier magique, comme Quen, encaisse le sort à la place de la cible.</em></p>" : ""}${m.note ? `<p><em>${m.note}</em></p>` : ""}<p class="dmv-cout">${m.cout} END${jet ? ` · jet ${jet.total}` : ""}</p>`, { titre: item.name, boutons: reussi ? boutonsDon(actor, id, m, jet?.total ?? 0, forceTarget) : [] });
  return ["libre", "mouvement"].includes(m.temps) ? null : { dmv: true, fullRound: m.temps === "round" };
}
export async function utiliserDevotion(actor, items, devotion = null) {
  const v = lire(actor);
  if (!v.devotion) { prevenir("Aucun niveau en Dévotion."); return null; }
  if (items.length !== 2 || items.some(i => !i)) { prevenir("Il faut posséder les deux dons réunis."); return null; }
  const f = items.map(i => fiche(actor, i)), cout = R.coutDevotion(f[0].m.cout, f[1].m.cout, v);
  if (!(await payer(actor, cout))) return null;
  const nom = devotion?.name ?? items.map(i => i.name).join(" + "), jet = await jetCapacite(actor, `Dévotion : ${nom}`, "will", v.devotion + Math.floor(v.ancien / 2) + (pleineLune() ? 2 : 0));
  if (!jet) return null;
  const texte = devotion ? `<p>${DEVOTIONS.find(d => d.id === devotion.flags[ID].devotion).texte}</p>` : "";
  const parties = [], boutons = [];
  for (const [i, it] of items.entries()) {
    const ok = typeof f[i].m.jet !== "number" || jet.total >= f[i].m.jet;
    if (ok) { await effetsSurSoi(actor, it, f[i].m); boutons.push(...boutonsDon(actor, f[i].id, f[i].m, jet.total)); }
    parties.push(`<h5>${esc(it.name)}${ok ? "" : " (échec)"}</h5>${ok ? texteDon(f[i].id, f[i].version) : ""}`);
  }
  const uniques = [...new Map(boutons.map(b => [`${b.action}${b.texte}`, b])).values()];
  await dire(actor, `${texte}${parties.join("")}<p class="dmv-cout">${cout} END · jet ${jet.total}</p>`, { titre: nom, boutons: uniques });
  return { dmv: true, fullRound: f.some(x => x.m.temps === "round") };
}
const acteursChoisis = () => { const l = (canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(a => a?.isOwner); return l.length ? l : game.user.character ? [game.user.character] : []; };
export const cibles = () => [...(game.user.targets ?? [])].map(t => t.actor).filter(Boolean);
export async function resister({ competence, total, liberer }) {
  const l = acteursChoisis();
  if (!l.length) return prevenir("Sélectionne d’abord le pion qui résiste.");
  for (const a of l) {
    const jet = await a.rollSkillCheck(competence, Number(total) + 1);    // l'égalité profite au vampire
    if (liberer && jet?.total > Number(total) && a.statuses?.has(liberer)) await a.toggleStatusEffect(liberer, { active: false });
  }
}
async function endroitAuHasard(cible) { const { monsterHitTable, rollHitLocation } = await systeme("setup/config.mjs"); return (await rollHitLocation(monsterHitTable(cible))).loc; }
export async function appliquer(actor, d) {
  const l = cibles();
  if (!l.length && d.cible) l.push(await fromUuid(d.cible));           // cible choisie sur la carte par la barre
  if (!l.filter(Boolean).length) return prevenir("Cible d’abord les créatures touchées.");
  for (const c of l.filter(Boolean)) {
    if (d.sang && typeVictime(c) === "exsangue") { prevenir(`${c.name} n’a pas de sang : le sort est sans effet.`); continue; }
    if (d.saigne && !c.statuses?.has("bleed")) { prevenir(`${c.name} ne saigne pas : Hémorragie est sans effet.`); continue; }
    if (d.formule) {
      const n = await alea(d.formule), endroit = d.hasard ? await endroitAuHasard(c) : "torso";
      await viaMJ("degats", { source: actor.uuid, cible: c.uuid, payload: d.perce ? { weaponDamage: n, damageTypes: [], locationKey: "torso", bypassesWornArmor: true, bypassesNaturalArmor: true, sourceLabel: "Don" } : { weaponDamage: n, damageTypes: ["piercing"], locationKey: endroit, qualities: d.saignement ? ["bleeding"] : [], qualityValues: d.saignement ? { bleeding: String(d.saignement) } : {}, sourceLabel: "Don" } });
      if (d.rend) await gagnerSang(actor, n);
    }
    if (d.drain) { const n = await alea(d.drain); await viaMJ("end", { source: actor.uuid, cible: c.uuid, quantite: n }); const g = await gagnerSang(actor, n); await dire(actor, `<p>${esc(c.name)} perd ${n} END, ${esc(actor.name)} en récupère ${g}.</p>`, { titre: "Drain" }); }
    const rounds = d.duree ? await alea(d.duree) : 0;
    for (const s of String(d.statuts ?? "").split(",").filter(Boolean)) await viaMJ("statut", { source: actor.uuid, cible: c.uuid, statut: s, rounds });
    if (rounds) await dire(actor, `<p>${esc(c.name)} : ${rounds} round${rounds > 1 ? "s" : ""}.</p>`, { titre: "Durée de l’effet" });
  }
}
