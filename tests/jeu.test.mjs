/* Scénarios sur le vrai moteur de Foundry et les vrais modèles de Death March. */
import { test, before } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { disponible, FOUNDRY, monter, SYSTEME } from "./banc.mjs";
import { ID, MODULAIRE } from "../scripts/regles.mjs";
import * as O from "../scripts/objets.mjs";

const passer = { skip: !disponible && "Foundry ou Death March introuvable" };
let b, C, M, chat = [], de = 5, degats = [];
const U = () => foundry.utils;
let n = 0; const ident = () => `id${String(++n).padStart(14, "0")}`;

class Objet {
  static TYPES = []; get documentName() { return "Item"; }
  constructor(d, parent) { this.parent = this.actor = parent; this.id = d._id ?? ident(); this.uuid = `${parent.uuid}.Item.${this.id}`; Object.assign(this, { name: d.name, type: d.type, img: d.img, flags: structuredClone(d.flags ?? {}), effects: d.effects ?? [], statuses: new Set(d.statuses ?? []), _source: { system: structuredClone(d.system ?? {}) } }); this.lire(); }
  lire() { const Modele = b.modeles[this.type]; this.system = Modele ? new Modele(structuredClone(this._source.system), { parent: this }) : structuredClone(this._source.system); }
  async update(c) { const x = U().expandObject(c); if (x.system) U().mergeObject(this._source.system, x.system); if (x.flags) U().mergeObject(this.flags, x.flags); this.lire(); this.parent.preparer(); return this; }
  async delete() { this.parent[this.type === "base" ? "effects" : "items"].retirer(this.id); this.parent.preparer(); }
}
class Liste extends Array { static get [Symbol.species]() { return Array; } get(id) { return this.find(x => x.id === id); } retirer(id) { const i = this.findIndex(x => x.id === id); if (i >= 0) this.splice(i, 1); } }
class Acteur {
  static TYPES = [];
  get _stunned() { return this.system.derivedStats.sta.max > 0 && this.system.derivedStats.sta.value === 0; }
  async takeRecoveryAction() { return "repris"; } async recoverStamina(x) { await this.update({ "system.derivedStats.sta.value": this.system.derivedStats.sta.value + x }); } async castSpell() { return "système"; } async weaponAttack() { return "attaque"; }
}
class Joueur extends Acteur {
  get documentName() { return "Actor"; }
  constructor(nom, system = {}, items = []) { super(); Object.assign(this, { name: nom, type: "character", id: ident(), isOwner: true, flags: {}, statuses: new Set(), _source: { system }, items: new Liste(), effects: new Liste() }); this.uuid = `Actor.${this.id}`; registre.set(this.uuid, this); for (const i of items) this.items.push(new Objet(i, this)); this.preparer(); }
  *allApplicableEffects() { for (const e of [...this.effects, ...this.items.flatMap(i => (i.effects ?? []).filter(x => x.transfer))]) if (!e.disabled) yield { active: true, flags: e.flags, getFlag: () => undefined, statuses: new Set(e.statuses) }; }
  get appliedEffects() { return [...this.allApplicableEffects()]; }
  preparer() {
    this.system = new C(structuredClone(this._source.system), { parent: this }); this.system.prepareBaseData();
    for (const e of this.allApplicableEffects()) for (const c of b.compileActionsToChanges(e.flags?.["witcher-ttrpg-death-march"]?.actions)) if (c.phase === "initial") U().setProperty(this, c.key, U().getProperty(this, c.key) + Number(c.value));
    this.statuses = new Set([...(this.manuels ?? []), ...this.effects.flatMap(e => [...e.statuses])]); this.system.prepareDerivedData();
  }
  async update(c) { const x = U().expandObject(c); if (x.system) U().mergeObject(this._source.system, x.system); if (x.flags) U().mergeObject(this.flags, x.flags); this.preparer(); return this; }
  async createEmbeddedDocuments(t, l) { const cree = l.map(d => new Objet(t === "Item" ? d : { ...d, type: "base" }, this)); this[t === "Item" ? "items" : "effects"].push(...cree); this.preparer(); return cree; }
  async updateEmbeddedDocuments(_t, l) { for (const { _id, ...c } of l) await this.items.get(_id).update(c); }
  async toggleStatusEffect(id, { active }) { this.manuels ??= new Set(); active ? this.manuels.add(id) : this.manuels.delete(id); this.preparer(); }
  async rollProfessionSkill(s, { dc } = {}) { return { total: de + (this.system.stats[s.stat]?.value ?? 0) + s.level, dc, nom: s.skillName }; }
}
const registre = new Map();
const contient = (reel, voulu, ou) => { if (voulu && typeof voulu === "object" && !Array.isArray(voulu)) for (const [k, x] of Object.entries(voulu)) contient(reel?.[k], x, `${ou}.${k}`); else assert.deepEqual(reel, voulu, `${ou} modifié par le modèle`); };
const regler = (a, l) => { const p = a.items.find(i => i.type === "profession"), s = p._source.system, ou = { corps: [1, 1], celerite: [1, 2], chair: [1, 3], brume: [2, 1], chauveSouris: [2, 2], invisible: [2, 3], donAncien: [3, 1], devotion: [3, 2], primordial: [3, 3] };
  for (const [k, x] of Object.entries(l)) if (k === "sang") s.definingSkill.level = x; else if (k === "ancien") p.flags[MODULAIRE].extraPaths[0].skill1.level = x; else s[`skillPath${ou[k][0]}`][`skill${ou[k][1]}`].level = x; p.lire(); a.preparer(); };
const vampire = async (l = { sang: 5 }, stats = {}) => { const st = { ref: 6, dex: 6, body: 7, will: 8, emp: 6, spd: 6, int: 5, cra: 3, ...stats }, a = new Joueur("Vladimir", { stats: Object.fromEntries(Object.entries(st).map(([k, value]) => [k, { value }])) }, [O.race(), O.profession()]); regler(a, l); await M.accorderArmes(a); const s = M.situation(a); await a.update({ "system.derivedStats.hp.value": s.max, "system.derivedStats.sta.value": s.maxEnd }); return a; };
const poser = (a, ps, end) => a.update({ "system.derivedStats.hp.value": ps, ...(end === undefined ? {} : { "system.derivedStats.sta.value": end }) });

before(async () => {
  if (!disponible) return;
  b = await monter(); C = b.CharacterData;
  for (const K of [Acteur, Objet]) Object.setPrototypeOf(K.prototype, foundry.abstract.DataModel.prototype);   // parents acceptés par Foundry
  CONFIG.Actor.dataModels.character = C; CONFIG.Actor.documentClass = Acteur;
  const lune = { v: false }; globalThis.lune = lune;
  game.settings = { get: (_i, k) => k === "pleineLune" ? lune.v : /config|override/i.test(k) ? {} : false }; game.user = { id: "mj", isActiveGM: true, targets: new Set() };
  ui.notifications = { warn: t => chat.push(`! ${t}`), info() {} };
  globalThis.ChatMessage = { create: async d => { chat.push(d.content); return d; }, getSpeaker: () => ({}) };
  globalThis.fromUuid = async u => registre.get(u) ?? [...registre.values()].flatMap(a => a.items).find(i => i.uuid === u) ?? null;
  globalThis.Roll = class { constructor(f) { this.f = f; } async evaluate() { const x = this.f.replace(/(\d+)d6/g, (_, k) => k * 3); return { total: Function(`return ${x}`)() }; } };
  M = await import("../scripts/moteur.mjs");
  (await import("../scripts/correctifs.mjs")).installer({ utiliser: M.utiliser, avantAttaque: M.avantAttaque, prevenir: M.prevenir });
});

test("les 56 objets sont acceptés tels quels par les modèles de Death March", passer, () => {
  let total = 0;
  for (const [, l] of O.catalogue()) for (const d of l) {
    const Modele = b.modeles[d.type]; assert.ok(Modele, d.type);
    const m = new Modele(structuredClone(d.system), { strict: true }), src = m.toObject();
for (const [k, x] of Object.entries(d.system)) { assert.ok(k in src, `${d.name} : champ inconnu ${k}`); contient(JSON.parse(JSON.stringify(src[k])), JSON.parse(JSON.stringify(x)), `${d.name} : ${k}`); }
    total++;
  }
  assert.equal(total, 56);
  const q = CONFIG.WITCHER.weapon?.qualities ?? {}, connues = JSON.stringify(CONFIG.WITCHER); for (const s of ["bleeding", "armorPiercing", "improvedArmorPiercing", "balanced", "crushingForce", "longReach"]) assert.ok(connues.includes(s) || s in q, s);
  for (const k of O.COMPETENCES) assert.ok(CONFIG.WITCHER.skillMap[k], k);
});
test("caractéristiques et maximums suivent les niveaux", passer, async () => {
  const a = await vampire({ sang: 5 }); let s = a.system;
  assert.deepEqual([s.stats.ref.value, s.stats.dex.value, s.stats.body.value], [6, 7, 8], "race : DEX +1, COR +1"); assert.equal(s.derivedStats.hp.max, 40); assert.equal(s.derivedStats.sta.max, 45, "END + Don du sang");
  regler(a, { corps: 10, celerite: 10 }); s = a.system; assert.deepEqual([s.stats.ref.value, s.stats.dex.value, s.stats.body.value, s.stats.spd.value], [11, 12, 9, 11]);
  a.preparer(); a.preparer(); assert.equal(a.system.stats.ref.value, 11, "recalculer ne cumule pas");
  const fiche = await vampire({ sang: 10, corps: 10, celerite: 10 }, { ref: 10, dex: 10, body: 10, will: 8, spd: 7 }); s = fiche.system;
  assert.deepEqual([s.stats.ref.value, s.stats.dex.value, s.stats.body.value, s.stats.spd.value, s.derivedStats.sta.max], [15, 16, 12, 12, 60], "la fiche du Witcher's Journal");
  regler(fiche, { ancien: 10 }); s = fiche.system; assert.deepEqual([s.stats.ref.value, s.stats.dex.value, s.stats.body.value], [17, 18, 14]); assert.equal(s.stats.emp.value, 1); assert.equal(M.situation(fiche).max, 11 * 5 * 3);
  const humain = new Joueur("Humain", { stats: { body: { value: 7 }, will: { value: 7 } } }); assert.equal(humain.system.derivedStats.sta.max, 35, "un autre personnage ne change pas");
});
test("les armes suivent Don du sang, la rage et l'attaque imparable", passer, async () => {
  const a = await vampire({ sang: 2 }), arme = s => a.items.find(i => i.flags[ID]?.arme === s);
  assert.equal(arme("griffes").system.damage, "2d6"); regler(a, { sang: 9, corps: 1 }); await M.accorderArmes(a);
  assert.equal(arme("griffes").system.damage, "5d6+3"); assert.deepEqual(arme("morsure").system.qualities, ["bleeding", "improvedArmorPiercing"]); assert.ok(arme("griffes").system.qualities.includes("balanced")); assert.equal(arme("griffes").system.appliesMeleeBonus, false);
  await M.basculerImparable(a); assert.ok(arme("griffes").system.qualities.includes("crushingForce"));
  const end = M.situation(a).end; assert.equal(await a.weaponAttack(arme("griffes")), "attaque"); assert.equal(M.situation(a).end, end - 5); assert.ok(!arme("griffes").system.qualities.includes("crushingForce"), "une seule attaque");
  assert.equal(a.items.filter(i => i.type === "weapon").length, 2, "pas de doublon");
});
test("début de tour : régénère, paie, une seule fois par round", passer, async () => {
  const a = await vampire({ sang: 5 }); await poser(a, 30, 45); await M.debutDeTour(a, "c:1"); assert.deepEqual([M.situation(a).ps, M.situation(a).end], [33, 45], "gratuit au-dessus de la moitié");
  await M.debutDeTour(a, "c:1"); assert.equal(M.situation(a).ps, 33); await poser(a, 15); await M.debutDeTour(a, "c:2"); assert.deepEqual([M.situation(a).ps, M.situation(a).end], [18, 43]);
  await poser(a, 5); const s = M.situation(a); assert.equal(s.etat, "brise"); assert.equal(s.max, 40, "le vrai maximum, même blessé"); await M.debutDeTour(a, "c:3"); assert.deepEqual([M.situation(a).ps, M.situation(a).end], [8, 39]);
  await M.sursauter(a); assert.deepEqual([M.situation(a).ps, M.situation(a).end], [13, 34]);
  await a.update({ [`flags.${ID}.bloque`]: { raison: "Poussière de lune", rounds: 1 } }); await M.debutDeTour(a, "c:4"); assert.equal(M.situation(a).ps, 13); await M.debutDeTour(a, "c:5"); assert.equal(M.situation(a).ps, 16);
});
test("0 END : exsangue mais pas étourdi ; pas de récupération", passer, async () => {
  const a = await vampire(); await poser(a, 40, 0); await M.suivreEtats(a); assert.equal(a._stunned, false); assert.ok(a.statuses.has("dmv-exsangue"));
  assert.equal(await a.takeRecoveryAction(), null); await a.recoverStamina(8); assert.equal(M.situation(a).end, 0);
  const { rollMods } = await b.M("mechanics/statusEngine.mjs"); assert.equal(rollMods(a).all, -2, "le moteur de statuts applique bien -2");
  await M.gagnerSang(a, 10); await M.suivreEtats(a); assert.ok(!a.statuses.has("dmv-exsangue")); const h = new Joueur("H", {}); h.system.derivedStats.sta.max = 5; assert.equal(h._stunned, true); assert.equal(await h.takeRecoveryAction(), "repris");
});
test("gisant, debout, détruit, retour", passer, async () => {
  const a = await vampire({ sang: 5, chair: 5 }); await poser(a, -4, 20); await M.suivreEtats(a); assert.ok(a.statuses.has("unconscious")); assert.equal(a.system.healthState.dying, false, "aucun jet de mort"); assert.equal(a.system.stats.body.value, 8, "aucun malus d'agonie");
  de = 5; await M.resterDebout(a); assert.ok(!a.statuses.has("unconscious")); await poser(a, 5); await M.suivreEtats(a); assert.equal(a.effects.filter(e => e.flags[ID].debout).length, 0);
  await poser(a, -40, 20); await M.suivreEtats(a); assert.deepEqual([a.flags[ID].detruit.semaines, M.situation(a).end], [8, 0]); assert.ok(a.statuses.has("dead"));
  await M.debutDeTour(a, "x"); assert.equal(M.situation(a).ps, -40); for (let i = 0; i < 8; i++) await M.retirerSemaine(a); assert.deepEqual([M.situation(a).ps, M.situation(a).end, M.situation(a).etat], [1, 0, "brise"]); assert.ok(!a.statuses.has("dead"));
});
test("repos : la moitié de la RÉC, double à la pleine lune", passer, async () => {
  const a = await vampire(); await poser(a, 40, 10); await M.repos(a); assert.equal(M.situation(a).end, 14); lune.v = true; await M.repos(a); lune.v = false; assert.equal(M.situation(a).end, 22);
});
test("boire : END selon la victime, ivresse, dégâts transmis", passer, async () => {
  const a = await vampire(), h = new Joueur("Victime", {});
  await poser(a, 40, 0); const avant = M.situation(a).end; await M.boire(a, null, { victime: "humain" }); assert.equal(M.situation(a).end - avant, 12, "2d6 = 6, x2");
  await M.boire(a, null, { victime: "bete" }); assert.equal(M.situation(a).end, 18); await M.boire(a, null, { victime: "mage" }); assert.equal(M.situation(a).end, 36); assert.ok(!a.statuses.has("intoxicated")); await M.boire(a, null, { victime: "bete" }); assert.ok(a.statuses.has("intoxicated"), "24 PS en une heure");
  assert.equal(M.typeVictime(h), "humain"); assert.equal(M.typeVictime(a), "mage"); assert.equal(M.typeVictime({ type: "monster", system: { category: "specter" } }), "exsangue"); assert.equal(M.typeVictime({ type: "monster", system: { category: "beast" } }), "bete");
  assert.equal(M.degatsInfliges('<span class="wdm-attack-applied-hp">−12 HP</span>'), 12); assert.equal(M.degatsInfliges('<span class="wdm-attack-applied-hp">no damage</span>'), 0);
});
test("blessures critiques : stabilisation, fermeture, guérison", passer, async () => {
  const a = await vampire(), blesser = async criticalLevel => (await a.createEmbeddedDocuments("Item", [{ name: criticalLevel, type: "criticalWound", system: { criticalLevel, state: "unstabilized" } }]))[0];
  const s = await blesser("simple"), d = await blesser("deadly"); await M.debutDeTour(a, "b:1"); assert.equal(s.system.state, "unstabilized"); await M.debutDeTour(a, "b:2"); assert.equal(s.system.state, "stabilized"); assert.equal(d.system.state, "unstabilized");
  for (let i = 3; i <= 6; i++) await M.debutDeTour(a, `b:${i}`); assert.equal(d.system.state, "stabilized"); await M.fermerBlessure(a, d.id); assert.equal(M.situation(a).end, 15); assert.ok(!a.items.get(d.id));
  await M.avancerBlessures(a, 0); await M.avancerBlessures(a, 700); assert.ok(a.items.get(s.id)); await M.avancerBlessures(a, 720); assert.ok(!a.items.get(s.id), "12 minutes au niveau 5");
});
test("formes : coûts, durée, armure, invisibilité", passer, async () => {
  const a = await vampire({ sang: 5, brume: 3, chauveSouris: 6, invisible: 5 }), race = a.items.find(i => i.type === "race"); de = 10;
  await M.prendreForme(a, "chauveSouris"); assert.equal(M.situation(a).end, 35); assert.equal(race.system.naturalArmorSP, 8, "PA = niveau + 2"); await M.debutDeTour(a, "f:1"); assert.equal(M.situation(a).end, 33);
  await M.prendreForme(a, "invisible"); assert.ok(!a.statuses.has("dmv-invisible"), "impossible en chauve-souris"); await M.prendreForme(a, "chauveSouris"); assert.equal(race.system.naturalArmorSP, 0);
  await M.prendreForme(a, "invisible"); const { rollMods } = await b.M("mechanics/statusEngine.mjs"); assert.deepEqual([rollMods(a).attack, rollMods(a).defense], [5, 5]); assert.equal(a.system.skills.dex.stealth.modifier, 10); await M.coupRecu(a); assert.ok(!a.statuses.has("dmv-invisible"));
  await poser(a, 40, 45); await M.prendreForme(a, "brume"); assert.equal(a.effects.length, 1); for (let i = 1; i <= 3; i++) await M.debutDeTour(a, `g:${i}`); assert.equal(a.effects.length, 0, "un round par niveau"); de = 5;
});
test("dons : coût, effets sur soi, échec, sorts payés en PS, dévotion", passer, async () => {
  const a = await vampire({ sang: 5 }); await a.createEmbeddedDocuments("Item", [O.don("majeste"), O.don("brouillard"), O.don("cri"), O.don("hemomancie"), O.sort("caillot"), O.sort("ebullition"), O.don("rage-de-sang")]);
  const it = nom => a.items.find(i => i.name === nom); assert.deepEqual(await a.castSpell(it("Majesté")), { dmv: true, fullRound: false }); assert.equal(a.system.skills.emp.charisma.modifier, 3); assert.equal(M.situation(a).end, 35);
  assert.equal(await a.castSpell(it("Majesté")), null, "une seconde utilisation y met fin"); assert.equal(a.system.skills.emp.charisma.modifier, 0);
  assert.deepEqual(await a.castSpell(it("Cri")), { dmv: true, fullRound: true }); assert.ok(chat.at(-1).includes('data-formule="3d6"')); assert.ok(chat.at(-1).includes("Repositionnement (plus de 18)") && chat.at(-1).includes("Blocage (plus de 18)") && !chat.at(-1).includes("Esquive ("));
  regler(a, { donAncien: 1 }); await a.castSpell(it("Cri")); assert.ok(chat.at(-1).includes('data-formule="5d6"'), "Don ancien : version ancienne"); assert.ok(chat.at(-1).includes('data-statuts="staggered"'));
  de = 1; await poser(a, 40, 45); await a.castSpell(it("Brouillard")); assert.ok(chat.at(-1).includes("échoue")); assert.equal(M.situation(a).end, 35, "le sang est perdu quand même"); de = 5;
  await a.castSpell(it("Caillot")); assert.equal(a.system.derivedStats.shield, 15); await poser(a, 40, 3); await a.castSpell(it("Ébullition")); assert.deepEqual([M.situation(a).end, M.situation(a).ps], [0, 35], "8 : 3 END puis 5 PS");
  await poser(a, 40, 5); assert.equal(await a.castSpell(it("Cri")), null, "pas assez de sang"); assert.equal(M.situation(a).end, 5);
  await a.castSpell(it("Rage de sang")); await M.accorderArmes(a); assert.equal(a.items.find(i => i.name === "Griffes").system.damage, "4d6+1d6"); await poser(a, 40, 45); regler(a, { devotion: 1 }); assert.ok(await M.utiliserDevotion(a, [it("Cri"), it("Majesté")])); assert.equal(M.situation(a).end, 30, "10 + 5");
  assert.equal(await a.castSpell({ type: "spell", flags: {} }), "système", "les vrais sorts restent au système");
});
test("occupé à boire : ni attaque, ni don", passer, async () => {
  const a = await vampire(); await a.createEmbeddedDocuments("ActiveEffect", [O.effet("Boit", { transfer: false, drapeaux: { boit: "Actor.x" } })]); await a.createEmbeddedDocuments("Item", [O.don("cri")]);
  assert.equal(await a.weaponAttack(a.items.find(i => i.name === "Griffes")), null); assert.equal(await a.castSpell(a.items.find(i => i.name === "Cri")), null); await M.finirRepas(a); assert.equal(await a.weaponAttack(a.items.find(i => i.name === "Griffes")), "attaque");
});

test("les points d'appui dans Death March existent toujours", passer, () => {
  const lire = p => readFileSync(join(SYSTEME, "module", p), "utf8");
  const hook = lire("setup/socketHook.mjs"); for (const f of ["emitApplyDamage", "emitApplyStatus"]) assert.match(hook, new RegExp(`export function ${f}\\(`)); assert.match(hook, /payload\.directHp/); assert.match(hook, /wdm-attack-applied-hp">\$\{result\.finalDamage > 0 \? `−/);
  assert.match(lire("mechanics/holdRegistry.mjs"), /export function getHoldsSync/); assert.match(lire("mechanics/holdLink.mjs"), /export \{ normalizedActorUuid \}/); assert.match(lire("mechanics/stun.mjs"), /actor\._preStaDepleted/);
  assert.match(lire("sheets/actor/mixins/healSheetMixin.mjs"), /async _applyHealing\(actor, opts\)/); assert.match(lire("documents/mixins/combatRoundMixin.mjs"), /get _stunned\(\)/); assert.match(lire("documents/mixins/castSpellMixin.mjs"), /async castSpell\(item/); assert.match(lire("setup/hooks.mjs"), /onUpdateActorStun/);
  for (const k of ["unconscious", "dead", "intoxicated", "staggered", "stunned", "prone", "blinded", "poisoned", "restrained", "nausea", "pinned"]) assert.match(lire("setup/statusClauses.mjs"), new RegExp(`^    ${k}: \\{`, "m"), k);
});
test("le panneau s'affiche dans tous les états", passer, async () => {
  const { PanneauSang, placesLibres } = await import("../scripts/panneau.mjs"); game.user.isGM = true;
  const afficher = async a => { const p = Object.create(PanneauSang.prototype); p.vampire = a; const h = await p._renderHTML(); assert.ok(!/undefined|NaN|\[object/.test(h), h.match(/.{60}(undefined|NaN|\[object).{40}/)?.[0]); return h; };
  const a = await vampire({ sang: 5, donAncien: 4, brume: 5, chauveSouris: 5, invisible: 1, corps: 5, celerite: 2, chair: 1, devotion: 4, primordial: 1 });
  assert.deepEqual(placesLibres(a), { dons: 4, sorts: 0, devotions: 0, primordiaux: 0 }); assert.match(await afficher(a), /Dons : 4 à choisir/);
  await a.createEmbeddedDocuments("Item", ["hemomancie", "brouillard", "terreur", "cri"].map(O.don)); assert.deepEqual(placesLibres(a), { dons: 0, sorts: 5, devotions: 1, primordiaux: 1 }); assert.match(await afficher(a), /Forme de chauve-souris/);
  await poser(a, 3, 0); await a.createEmbeddedDocuments("Item", [{ name: "Côtes", type: "criticalWound", img: "x", flags: {}, system: { criticalLevel: "deadly", state: "unstabilized" } }]); assert.match(await afficher(a), /Refermer : 30 END/); await poser(a, -60, 10); await M.suivreEtats(a); assert.match(await afficher(a), /Corps détruit/);
  const vieux = await vampire({ sang: 10, donAncien: 10, primordial: 10, chair: 5, invisible: 5, ancien: 7 }); assert.match(await afficher(vieux), /Sang de l’Ancien : 7/);
});

test("les calculs sont branchés avant la préparation des acteurs", passer, () => {
  const jeu = readFileSync(join(FOUNDRY, "client/game.mjs"), "utf8"), langue = readFileSync(join(FOUNDRY, "client/helpers/localization.mjs"), "utf8"), entree = readFileSync(new URL("../scripts/main.mjs", import.meta.url), "utf8");
  const init = jeu.indexOf('Hooks.callAll("init")'), i18n = jeu.indexOf("await this.i18n.initialize()"), acteurs = jeu.indexOf("this.initializeDocuments();"), setup = jeu.indexOf('Hooks.callAll("setup")');
  assert.ok(init < i18n && i18n < acteurs && acteurs < setup); assert.match(langue, /Hooks\.callAll\("i18nInit"\)/); assert.match(entree, /Hooks\.once\("i18nInit", \(\) => \{ if \(actif\(\)\) installer/);
});

test("sorts de sang : défenses proposées, format du livre, durées", passer, async () => {
  const a = await vampire({ sang: 5 }); await a.createEmbeddedDocuments("Item", ["hemorragie", "aiguilles", "entraves", "pluie-ecarlate", "caillot", "ebullition"].map(O.sort)); const it = n => a.items.find(i => i.name === n), carte = async n => { await poser(a, 40, 45); await a.castSpell(it(n)); return chat.at(-1); };
  let c = await carte("Hémorragie"); assert.ok(c.includes("Résistance à la magie (plus de 18)")); for (const x of ["Coût en END", "Effet", "Portée", "Durée", "Défense"]) assert.ok(c.includes(`<strong>${x} :</strong>`), x);
  c = await carte("Aiguilles"); assert.ok(c.includes("Esquive (plus de") && c.includes("Blocage (plus de") && c.includes("Bouclier magique")); c = await carte("Entraves"); assert.ok(c.includes("Se libérer : Physique"));
  const envois = [], cible = { name: "Garde", uuid: "Actor.g", type: "monster", system: { category: "humanoid" }, statuses: new Set() }; game.user.targets = new Set([{ actor: cible }]);
  await poser(a, 40, 0); await M.appliquer(a, { formule: "0", rend: "1", sang: "1", saigne: "1" }); assert.match(chat.at(-1), /ne saigne pas/); cible.system.category = "specter"; cible.statuses.add("bleed"); await M.appliquer(a, { formule: "0", sang: "1" }); assert.match(chat.at(-1), /pas de sang/); game.user.targets = new Set();
  await carte("Caillot"); await a.castSpell(it("Caillot")); assert.equal(a.system.derivedStats.shield, 15, "un nouveau Caillot remplace le précédent"); for (let i = 1; i <= 10; i++) await M.debutDeTour(a, `q:${i}`); assert.equal(a.system.derivedStats.shield, 0, "il dure 10 rounds");
  await carte("Pluie écarlate"); await poser(a, 10, 30); await M.debutDeTour(a, "p:1"); assert.equal(M.situation(a).end, 30, "régénération gratuite"); assert.ok(chat.at(-1).includes("Pluie écarlate, Résistance à la magie (plus de 18)") && chat.at(-1).includes('data-formule="2d6"')); for (let i = 2; i <= 5; i++) await M.debutDeTour(a, `p:${i}`); assert.equal(a.effects.length, 0, "cinq rounds");
});

test("Sang de l'Ancien : l'empathie s'éteint, 10 en tout", passer, async () => {
  const { perteEMP } = await import("../scripts/correctifs.mjs"); assert.deepEqual([0, 1, 4, 7, 10].map(ancien => perteEMP({ ancien })), [0, 2, 4, 7, 10]);
  const a = await vampire({ sang: 10, ancien: 4 }, { emp: 9 }); assert.equal(a.system.stats.emp.value, 5); regler(a, { ancien: 7 }); assert.equal(a.system.stats.emp.value, 2);
});

/* ── Bugs trouvés en jeu ─────────────────────────────────────────────── */
const duSysteme = p => readFileSync(join(SYSTEME, "module", p), "utf8");
test("mordre fait boire, d'après les vrais drapeaux du message d'attaque", passer, async () => {
  const a = await vampire(), w = a.items.find(i => i.flags?.["dm-vampire-superieur"]?.arme === "morsure"); await poser(a, 40, 0);
  const trouver = globalThis.fromUuid; globalThis.fromUuid = async u => u === "arme" ? { flags: w.flags, actor: a } : u === "garde" ? null : trouver?.(u) ?? null;
  const message = { type: "base", system: {}, content: '<span class="wdm-attack-applied-hp">−11 HP</span>', flags: { "witcher-ttrpg-death-march": { attackWeaponUuid: "arme", defenderUuid: "garde" } }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  await M.suivreAttaque(message); const bu = M.situation(a).end; assert.ok(bu > 0, "la morsure doit rendre de l'END"); await M.suivreAttaque(message); assert.equal(M.situation(a).end, bu, "une seule fois par attaque");
  globalThis.fromUuid = trouver;
  const mixin = duSysteme("documents/mixins/weaponAttackMixin.mjs"); assert.match(mixin, /attackWeaponUuid/); assert.match(mixin, /defenderUuid/);
});
test("onglet Magie : dons, sorts et dévotions sont rangés", passer, async () => {
  const a = await vampire({ sang: 5 }); await a.createEmbeddedDocuments("Item", [...["cri", "terreur"].map(O.don), O.sort("hemorragie"), O.devotion("suaire")]); for (const i of a.items) i.toObject = () => ({ name: i.name, img: i.img, flags: i.flags, system: i.system });
  const g = M.groupesMagie(a); assert.deepEqual(g.map(x => [x.label, x.items.length, x.tiers.reduce((n, t) => n + t.items.length, 0)]), [["Dons du sang", 2, 2], ["Sorts de sang", 1, 1], ["Dévotions", 1, 1]]); assert.ok(g.every(x => x.items.every(i => i.id && i.meta)));
  const { installerMagie } = await import("../scripts/correctifs.mjs"); class Fiche { async _prepareContext() { return { magicGroups: [{ key: "spells", items: [] }], hasMagic: false }; } } CONFIG.Actor.sheetClasses = { character: { x: { cls: Fiche } } }; installerMagie(M.groupesMagie);
  const f = new Fiche(); f.actor = a; const ctx = await f._prepareContext(); assert.equal(ctx.hasMagic, true); assert.equal(ctx.magicGroups.length, 4); f.actor = new Joueur("Autre", {}); assert.equal((await f._prepareContext()).magicGroups.length, 1);
  assert.match(duSysteme("sheets/actor/base.mjs"), /ctx\.magicGroups = \[/);
});
test("la morsure n'est pas une main secondaire, le panneau n'est pas une fiche", passer, async () => {
  const a = await vampire(), w = a.items.find(i => i.flags?.["dm-vampire-superieur"]?.arme === "morsure"); assert.equal(O.arme("morsure", 5).system.slot, "left", "emplacement enregistré, sans conflit de main"); assert.equal(w.system.slot, "right", "pas de malus de main secondaire");
  assert.ok(!/this\.actor/.test(readFileSync(new URL("../scripts/panneau.mjs", import.meta.url), "utf8")));
});
test("un double-clic ne paie qu'une fois", passer, async () => {
  const a = await vampire({ sang: 5 }); await a.createEmbeddedDocuments("Item", [O.don("terreur")]); await poser(a, 30, 40); const it = a.items.find(i => i.name === "Terreur");
  await Promise.all([a.castSpell(it), a.castSpell(it)]); assert.equal(M.situation(a).end, 30); assert.equal(a.effects.length, 1);
  const { PanneauSang } = await import("../scripts/panneau.mjs"); let n = 0; const faux = { occupe: false, vampire: { update: async () => { n++; await new Promise(r => setTimeout(r, 5)); }, flags: {} } }, clic = () => PanneauSang.DEFAULT_OPTIONS.actions.bloquer.call(faux, null, { dataset: { raison: "Sang noir", rounds: "-1" } });
  await Promise.all([clic(), clic()]); assert.equal(n, 1); await clic(); assert.equal(n, 2, "le bouton redevient utilisable");
});
