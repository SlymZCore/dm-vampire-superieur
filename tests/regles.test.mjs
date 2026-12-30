/* node --test tests/ : les chiffres du PDF */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../scripts/regles.mjs";
import { DONS, SORTS, DEVOTIONS, PALIERS } from "../scripts/contenu.mjs";
const v = x => ({ ...R.VIDE, ...x });

test("tables du PDF : armes, régénération, Corps surnaturel", () => {
  assert.deepEqual([1, 3, 5, 7, 9].map(n => { const a = R.armes(n); return [a.griffes, a.saignement, a.morsure, a.sangBu]; }), [["2d6", 25, "3d6", "1d6"], ["3d6", 25, "4d6", "1d6"], ["4d6", 50, "4d6+3", "2d6"], ["5d6", 50, "5d6+2", "2d6"], ["5d6+3", 75, "6d6", "3d6"]]);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(R.regeneration), [1, 1, 2, 2, 3, 3, 5, 5, 7, 10]);
  assert.deepEqual(R.corpsSurnaturel(5), { ref: 2, dex: 2, body: 1 }); assert.deepEqual(R.corpsSurnaturel(10), { ref: 5, dex: 5, body: 1 });
  for (let n = 1; n <= 10; n++) { const t = x => Object.values(R.corpsSurnaturel(x)).reduce((a, b) => a + b); assert.ok(t(n) > t(n - 1), `niveau ${n}`); }
});
test("états du corps et coût de la régénération", () => {
  const e = ps => R.etatCorps(ps, 40, 8);
  assert.deepEqual([40, 20, 19, 8, 7, 1, 0, -39, -40].map(e), ["entame", "entame", "meurtri", "meurtri", "brise", "brise", "gisant", "gisant", "detruit"]);
  assert.deepEqual(R.ETATS.map(x => R.coutRegeneration(x, v({ sang: 5 }))), [0, 2, 4, 6, null]);
  assert.deepEqual(R.ETATS.map(x => R.coutRegeneration(x, v({ sang: 5, chair: 1 }))), [0, 0, 2, 4, null], "Chair souveraine : une ligne de mieux, sauf détruit");
  assert.equal(R.coutRegeneration("gisant", v({ ancien: 1 })), 0);
  assert.deepEqual([1, 4, 7, 10].map(ancien => R.vitesse(v({ sang: 10, ancien }))), [15, 15, 20, 30]);
});
test("un round, plusieurs rounds, sursaut", () => {
  const s = { ps: 10, end: 45, max: 40, seuil: 8, v: v({ sang: 5 }) };
  assert.deepEqual((({ ps, end, cout, gain }) => [ps, end, cout, gain])(R.unRound(s)), [13, 43, 2, 3]);
  assert.equal(R.unRound({ ...s, end: 1 }).aSec, true); assert.equal(R.unRound({ ...s, bloque: true }).gain, 0); assert.equal(R.unRound({ ...s, ps: 39 }).ps, 40);
  assert.equal(R.plusieursRounds(s, 100, { payer: false }).faits, 0, "sans payer, il reste meurtri"); assert.equal(R.plusieursRounds({ ...s, ps: 20 }, 100, { payer: false }).ps, 40);
  assert.equal(R.sursaut(s), 5); assert.equal(R.sursaut({ ...s, ps: 0 }), 0, "jamais gisant"); assert.equal(R.sursaut({ ...s, end: 2 }), 2);
});
test("maximums, retour, blessures", () => {
  assert.equal(R.maxEND(10, v({ sang: 10 })), 60, "les 60 END de la fiche"); assert.equal(R.maxPS(10, v({ ancien: 1 })), 100); assert.equal(R.maxPS(15, v({ ancien: 10 })), 225, "les 225 PS du profil");
  assert.equal(R.semainesRetour(-3, v({ sang: 1 })), 10); assert.equal(R.semainesRetour(-40, v({ sang: 5 })), 8); assert.equal(R.semainesRetour(-10, v({ sang: 10 })), 1);
  assert.deepEqual(["simple", "complex", "difficult", "deadly"].map(k => [R.blessure(k).stabilisation, R.blessure(k).cout]), [[2, 5], [3, 10], [4, 20], [6, 30]]);
  assert.equal(R.delaiGuerison("simple", v({ sang: 5 })), 720); assert.equal(R.sdDebout(0), 10); assert.equal(R.sdDebout(-9), 18);
});
test("dons : nombre, versions, coûts, Ancien", () => {
  assert.equal(R.nombreDons(v({ sang: 4 })), 1); assert.equal(R.nombreDons(v({ sang: 5 })), 2); assert.equal(R.nombreDons(v({ sang: 10, donAncien: 10 })), 8, "huit au plus");
  assert.deepEqual([1, 2, 3, 9].map(primordial => R.nombrePrimordiaux(v({ primordial }))), [1, 1, 2, 5]); assert.equal(R.nombrePrimordiaux(v({ primordial: 10 })), Infinity);
  assert.deepEqual([0, 1, 3, 4, 7, 10].map(devotion => R.nombreDevotions(v({ devotion }))), [0, 1, 1, 2, 3, 4]);
  assert.equal(R.versionDon(v({ sang: 5 })), 0); assert.equal(R.versionDon(v({ donAncien: 1 })), 1); assert.equal(R.versionDon(v({ donAncien: 5, primordial: 1 }), true), 2); assert.equal(R.versionDon(v({ primordial: 10 })), 2);
  assert.deepEqual([0, 1, 2].map(R.nombreSorts), [2, 5, 8]);
  assert.equal(R.mecanique("cri", 0).cout, 10); assert.equal(R.mecanique("cri", 2).cout, 15); assert.equal(R.mecanique("cri", 2).temps, "action"); assert.equal(R.mecanique("bond", 0).cout, 5); assert.equal(R.mecanique("pas-d-ombre", 2).cout, 15);
  assert.equal(R.mecanique("cri", 2, v({ ancien: 4 })).cout, 8); assert.equal(R.mecanique("telepathie", 0).cout, 0); assert.equal(R.mecanique("telepathie", 1).cout, 10); assert.equal(R.coutDevotion(10, 15, v({})), 20);
  assert.equal(R.niveauDon(v({ sang: 6, donAncien: 3 })), 6); assert.equal(R.niveauDon(v({ sang: 10, ancien: 10 }), true), 17);
  const pret = v({ sang: 10, primordial: 10, chair: 5, invisible: 5 }); assert.ok(R.peutDevenirAncien(pret)); assert.ok(!R.peutDevenirAncien({ ...pret, chair: 4 }));
});
test("chaque don, sort et dévotion a sa mécanique, et les dés du texte correspondent", () => {
  assert.equal(DONS.length, 30); assert.equal(SORTS.length, 8); assert.equal(DEVOTIONS.length, 14); assert.deepEqual(PALIERS.map(p => p.niveau), [1, 4, 7, 10]);
  for (const d of DONS) for (const i of [0, 1, 2]) {
    const m = R.mecanique(d.id, i); assert.ok(m, d.id); assert.ok(Number.isFinite(m.cout), d.id);
    const propre = R.MECANIQUES[d.id].versions[i].degats; if (propre) assert.ok(d.textes[i].includes(propre), `${d.nom} v${i} : ${propre} absent du texte`);
    const sd = /SD (\d+)/.exec(d.textes[0]); if (sd) assert.equal(R.MECANIQUES[d.id].jet, Number(sd[1]), d.nom);
  }
  for (const s of SORTS) { const m = R.mecanique(s.id, 0); assert.equal(m.cout, s.cout); if (m.degats) assert.ok(s.texte.includes(m.degats), s.nom); }
});
test("tirage 1d6 puis 1d10 : les 30 dons, une fois chacun", () => {
  const vus = new Set(); for (const d6 of [1, 3, 5]) for (let d10 = 1; d10 <= 10; d10++) vus.add(R.donAuHasard(d6, d10).id);
  assert.equal(vus.size, 30); assert.equal(R.donAuHasard(1, 4), R.donAuHasard(2, 4)); const t = R.tirerDons(8); assert.equal(new Set(t).size, 8);
});
test("boire : 20 PS par heure", () => { assert.equal(R.busDansLHeure([{ t: 0, n: 9 }, { t: 3000, n: 7 }], 3700), 7); assert.deepEqual(Object.values(R.VICTIMES).map(x => x.mult), [1, 2, 3, 0]); });

test("la défense écrite et la défense jouée sont les mêmes", () => {
  const mots = { "Résistance à la magie": "resistmagic", "Résistance à la contrainte": "resistcoerc", Vigilance: "awareness", Esquive: "dodge", Repositionnement: "athletics", Blocage: "melee" };
  for (const s of SORTS) {
    const m = R.mecanique(s.id, 0), dit = Object.keys(mots).filter(k => s.defense.includes(k)).map(k => mots[k]).sort(); assert.deepEqual([...R.defensesDe(m)].sort(), dit, `${s.nom} : ${s.defense}`); assert.equal(!!m.bouclierMagique, s.defense.includes("Bouclier magique"), s.nom);
    for (const k of ["portee", "duree", "defense", "texte", "groupe"]) assert.ok(s[k], `${s.nom} : ${k}`); if (m.degats || m.statuts) assert.ok(dit.length, `${s.nom} attaque sans défense`);
  }
  for (const d of DONS) { const jouees = new Set([0, 1, 2].flatMap(i => R.defensesDe(R.mecanique(d.id, i)))), dit = Object.keys(mots).filter(k => d.defense.includes(k)).map(k => mots[k]);
    if (/griffes/.test(d.defense)) assert.deepEqual([...jouees].sort(), ["athletics", "dodge", "melee"], d.nom); else assert.deepEqual([...jouees].sort(), dit.sort(), `${d.nom} : ${d.defense}`);
    for (const i of [0, 1, 2]) { const m = R.mecanique(d.id, i); if (m.degats) assert.ok(R.defensesDe(m).length, `${d.nom} v${i} attaque sans défense`); } }
});
