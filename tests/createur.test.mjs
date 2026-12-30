/* Le vampire dans « Death March - Créateur de personnage ». */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { DONS, SORTS } from "../scripts/contenu.mjs";
import { don, sort } from "../scripts/objets.mjs";
const base = new URL("../../dm-createur-personnage/scripts/", import.meta.url), passer = { skip: !existsSync(new URL("extensions.mjs", base)) && "créateur introuvable" };
const [D, R, G, L, B, X] = passer.skip ? [] : await Promise.all(["data", "rules", "generator", "lifepath", "builder"].map(f => import(new URL(`${f}.mjs`, base)))).then(async l => [...l, await import("../scripts/createur.mjs")]);
const objets = passer.skip ? [] : await X.register({ RACES: D.RACES, PROFESSIONS: D.PROFESSIONS });
const stock = [...DONS.map(d => don(d.id)), ...SORTS.map(s => sort(s.id))].map(i => ({ uuid: `u:${i.name}`, name: i.name, class: i.system.class, item: i })), candidats = req => stock.filter(e => e.class === req.class);
const creer = async (pre = () => {}, opts = {}) => { const s = Object.assign(G.newState(), { statMethod: "p70", skillMethod: "book" }); pre(s); await G.complete(s, { io: { candidates: candidats }, ...opts }); return s; };

test("race et profession vont ensemble", passer, () => {
  assert.ok(R.compatible("vampire", "vampire")); for (const p of Object.keys(D.PROFESSIONS)) if (p !== "vampire") assert.ok(!R.compatible("vampire", p), p); for (const r of Object.keys(D.RACES)) if (r !== "vampire") assert.ok(!R.compatible(r, "vampire"), r);
  let s = G.newState(); G.setRace(s, "vampire"); assert.equal(s.profession, "vampire"); G.setRace(s, "nain"); assert.equal(s.profession, null); s = G.newState(); G.setRace(s, "elfe"); G.setProfession(s, "vampire"); assert.equal(s.race, "vampire"); G.setProfession(s, "sorceleur"); assert.equal(s.race, "sorceleur");
});
test("300 vampires au hasard respectent toutes les règles", passer, async () => {
  const vus = new Set(), raisons = new Set(); let hemo = 0;
  for (const statMethod of D.STAT_METHODS.map(m => m.id)) for (let i = 0; i < 43; i++) {
    const s = await creer(x => { x.statMethod = statMethod; x.skillMethod = statMethod === "npc" ? "npc" : "book"; G.setProfession(x, "vampire"); });
    assert.deepEqual([...R.checkStats(s), ...R.checkSkills(s), ...R.checkChoices(s)], []); assert.equal(s.gear.length, 5);
    const n = X.donsPermis(s), dons = s.magic[0].map(u => u.slice(2)); assert.equal(n, s.ranks.def >= 5 ? 2 : 1); assert.equal(new Set(dons).size, n); dons.forEach(d => vus.add(d));
    const h = dons.includes("Hémomancie"); hemo += h; assert.equal(s.magic[1]?.length ?? 0, h ? 2 : 0); assert.equal(s.life.events.length, [1, 3, 5][s.life.sel.age]); raisons.add(L.lifeChoice(s, "reason").label); assert.ok(s.coin >= 200 && s.coin <= 1200);
  }
  assert.equal(vus.size, 30, "tous les dons sortent"); assert.equal(raisons.size, 6, "toutes les raisons sortent"); assert.ok(hemo > 0);
});
test("chaque table compte le bon nombre de faces", passer, () => { const t = L.lifeTables({ race: "vampire", life: { sel: {} } }); assert.deepEqual(t.map(x => x.options.reduce((n, o) => n + o.w, 0)), [10, 10, 10, 10, 10, 10, 6, 10, 10, 10]); });
test("la fiche construite porte race, profession, armes et dons", passer, async () => {
  const s = await creer(x => { G.setRace(x, "vampire"); x.name = "Orianna"; }), copie = n => structuredClone(objets.find(o => o.type === n));
  const a = await B.buildActor(s, { raceItem: copie("race"), professionItem: copie("profession"), find: async () => null, magicItems: s.magic.flat().map(u => structuredClone(stock.find(e => e.uuid === u).item)) });
  const types = t => a.items.filter(i => i.type === t).map(i => i.name); assert.deepEqual(types("weapon"), ["Griffes", "Morsure"]); assert.equal(a.items.find(i => i.type === "profession").system.definingSkill.level, s.ranks.def); assert.equal(types("spell").length, s.magic.flat().length);
  assert.match(a.system.general.background, /Rapport au sang/); assert.match(a.system.general.background, /toute sa puissance/); assert.match(a.system.general.socialStanding, /démasqué/); assert.equal(R.derived(s).END, R.derived(s).PS + s.ranks.def);
});
test("les autres personnages ne changent pas", passer, async () => { for (let i = 0; i < 60; i++) { const s = await creer(x => G.setProfession(x, "barde")); assert.notEqual(s.race, "vampire"); assert.deepEqual([...R.checkStats(s), ...R.checkSkills(s)], []); } const m = Object.assign(G.newState(), { profession: "barde", race: "humain" }); assert.deepEqual(R.magicReqs(m), []); });
