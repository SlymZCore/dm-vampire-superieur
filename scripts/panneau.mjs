/* Panneau « Sang » : la réserve, les états, les actions et les dons d'un vampire. */
import { DONS, SORTS, DEVOTIONS } from "./contenu.mjs";
import * as R from "./regles.mjs";
import { ID, MODULAIRE } from "./regles.mjs";
import * as M from "./moteur.mjs";
import { don as creerDon, sort as creerSort, devotion as creerDevotion, ICONES } from "./objets.mjs";
import { effetsActifs, estVampire, forme, lire, perteEMP, professionDe } from "./correctifs.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const { esc, prevenir } = M;

/* ── Choix qui se débloquent avec les niveaux ────────────────────────── */
export function placesLibres(actor) {
  const v = lire(actor), dons = M.donsDe(actor), hemo = dons.find(d => d.flags[ID].don === "hemomancie"), dev = R.devotionsPossibles(dons.map(d => d.flags[ID].don)), connues = M.devotionsDe(actor).map(d => d.flags[ID].devotion);
  const prim = R.nombrePrimordiaux(v);
  return {
    dons: Math.max(0, (v.ancien >= 10 ? DONS.length : R.nombreDons(v)) - dons.length),
    sorts: hemo ? Math.max(0, R.nombreSorts(M.versionItem(actor, hemo)) - M.sortsDe(actor).length) : 0,
    devotions: Math.min(Math.max(0, R.nombreDevotions(v) - connues.length), dev.filter(d => !connues.includes(d.id)).length),
    primordiaux: prim === Infinity || v.ancien >= 10 ? 0 : Math.max(0, Math.min(prim, dons.length) - dons.filter(d => d.flags[ID].primordial).length)
  };
}
async function choisir(titre, n, options) {
  const content = `<p>${n > 1 ? `Choisis-en ${n} au plus.` : "Choisis-en un."}</p><div class="dmv-choix">${options.map(o => `<label title="${esc(o.aide ?? "")}"><input type="${n > 1 ? "checkbox" : "radio"}" name="c" value="${o.id}"><span><strong>${esc(o.nom)}</strong><small>${o.detail ?? ""}</small></span></label>`).join("")}</div>`;
  const r = await DialogV2.wait({ window: { title: titre }, classes: ["dmv-dialogue"], position: { width: 640 }, content, rejectClose: false, buttons: [
    { action: "ok", label: "Prendre", default: true, callback: (_e, b) => [...b.form.querySelectorAll('[name="c"]:checked')].map(x => x.value) }, { action: "non", label: "Annuler", callback: () => null }] });
  return Array.isArray(r) ? r.slice(0, n) : [];
}
export async function ajouter(actor, type) {
  const libre = placesLibres(actor)[type];
  if (!libre) return prevenir("Rien à choisir pour l’instant.");
  if (type === "dons") {
    const eus = M.donsDe(actor).map(d => d.flags[ID].don), ids = await choisir("Dons du sang", libre, DONS.filter(d => !eus.includes(d.id)).map(d => ({ id: d.id, nom: d.nom, detail: `${d.titre}. ${d.textes[0]}` })));
    if (ids.length) await actor.createEmbeddedDocuments("Item", ids.map(creerDon));
  } else if (type === "sorts") {
    const eus = M.sortsDe(actor).map(d => d.flags[ID].sort), ids = await choisir("Sorts de sang", libre, SORTS.filter(s => !eus.includes(s.id)).map(s => ({ id: s.id, nom: s.nom, detail: `${s.cout} END. ${s.texte}` })));
    if (ids.length) await actor.createEmbeddedDocuments("Item", ids.map(creerSort));
  } else if (type === "devotions") {
    const eus = M.devotionsDe(actor).map(d => d.flags[ID].devotion), ids = await choisir("Dévotions", libre, R.devotionsPossibles(M.donsDe(actor).map(d => d.flags[ID].don)).filter(d => !eus.includes(d.id)).map(d => ({ id: d.id, nom: d.nom, detail: `${d.dons.map(x => DONS.find(y => y.id === x).nom).join(" + ")}. ${d.texte}` })));
    if (ids.length) await actor.createEmbeddedDocuments("Item", ids.map(creerDevotion));
  } else {
    const ids = await choisir("Version primordiale", libre, M.donsDe(actor).filter(d => !d.flags[ID].primordial).map(d => ({ id: d.id, nom: d.name, detail: DONS.find(x => x.id === d.flags[ID].don).textes[2] })));
    if (ids.length) await actor.updateEmbeddedDocuments("Item", ids.map(_id => ({ _id, [`flags.${ID}.primordial`]: true })));
  }
}
/** Tirage du PDF : 1d6 pour la liste, 1d10 pour le don, en relançant les doublons. */
export async function tirer(actor) {
  if (!placesLibres(actor).dons) return prevenir("Aucun don à tirer.");
  const eus = M.donsDe(actor).map(d => d.flags[ID].don);
  for (let i = 0; i < 200; i++) {
    const liste = await new Roll("1d6").evaluate(), de = await new Roll("1d10").evaluate(), d = R.donAuHasard(liste.total, de.total);
    if (eus.includes(d.id)) continue;
    await actor.createEmbeddedDocuments("Item", [creerDon(d.id)]);
    return M.dire(actor, `<p>${liste.total} puis ${de.total} : <strong>${esc(d.nom)}</strong>, ${d.titre.toLowerCase()}.</p>`, { titre: "Don tiré au hasard" });
  }
}
export async function changerAncien(actor, delta) {
  const p = professionDe(actor), v = lire(actor), n = Math.max(0, Math.min(10, v.ancien + delta));
  if (n === v.ancien) return;
  if (delta > 0 && !R.peutDevenirAncien(v)) return prevenir("Conditions : Don du sang 10, Don primordial 10, Chair souveraine 5 et Invisibilité supérieure 5.");
  if (delta > 0 && [1, 4, 7, 10].includes(n)) {
    const ok = await DialogV2.confirm({ window: { title: "Sang de l’Ancien" }, content: `<p>Ce palier réduit son EMP pour toujours : -${perteEMP({ ...v, ancien: n }) - perteEMP(v)}. À 0, il devient un PNJ. L’épreuve a-t-elle été jouée ?</p>`, rejectClose: false });
    if (!ok) return;
  }
  const extra = foundry.utils.deepClone(p.flags[MODULAIRE].extraPaths);
  extra[0].skill1.level = n;
  await p.update({ [`flags.${MODULAIRE}.extraPaths`]: extra });
  if (n >= 10) await actor.createEmbeddedDocuments("Item", DONS.filter(d => !M.donsDe(actor).some(i => i.flags[ID].don === d.id)).map(d => creerDon(d.id)));
}

/* ── Fenêtre ─────────────────────────────────────────────────────────── */
const btn = (action, texte, { data = {}, actif = false, off = false, aide = "", icone = "" } = {}) => `<button type="button" data-action="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(" ")} class="${actif ? "est-actif" : ""}" ${off ? "disabled" : ""} ${aide ? `data-tooltip="${esc(aide)}"` : ""} aria-pressed="${actif}">${icone ? `<i class="fa-solid ${icone}" inert></i> ` : ""}${texte}</button>`;
const jauge = (classe, nom, v, max) => `<div class="dmv-jauge ${classe}"><span>${nom}</span><div><i style="width:${max > 0 ? Math.max(0, Math.min(100, v / max * 100)) : 0}%"></i></div><strong>${v} / ${max}</strong></div>`;

const parNom = (x, y) => x.name.localeCompare(y.name);
export class PanneauSang extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["dmv-panneau"], tag: "section", window: { title: "Sang", icon: "fa-solid fa-droplet", resizable: true }, position: { width: 560, height: 680 },
    actions: {
      sursaut() { return M.sursauter(this.vampire, Number(this.element.querySelector('[name="sursaut"]')?.value) || Infinity); },
      async regenerer() { const r = await M.regenerer(this.vampire); if (!r) return prevenir("Rien à régénérer, ou plus assez de sang."); return M.dire(this.vampire, `<p>Récupère ${r.ps} PS pour ${r.end} END.</p>`, { titre: "Régénération" }); },
      repos() { return M.repos(this.vampire); },
      boire() { const c = M.cibles()[0] ?? null, t = this.element.querySelector('[name="victime"]').value; if (!c && !t) return prevenir("Cible une victime, ou précise de quel sang il s’agit."); return M.boire(this.vampire, c, { victime: t || null }); },
      async proie() { const c = await M.proieDe(this.vampire); return c ? M.mordreProie(this.vampire, c) : prevenir("Il n’immobilise personne."); },
      cesser() { return M.finirRepas(this.vampire); },
      celerite() { return M.celerite(this.vampire, M.cibles()[0]); },
      imparable() { return M.basculerImparable(this.vampire); },
      forme(_e, t) { return M.prendreForme(this.vampire, t.dataset.forme); },
      brume() { return M.prendreForme(this.vampire, "brume", { defense: true }); },
      masque(_e, t) { const [texte, sd] = R.MASQUE[t.dataset.i]; return M.masque(this.vampire, sd, texte); },
      bloquer(_e, t) { const b = this.vampire.flags?.[ID]?.bloque; return this.vampire.update({ [`flags.${ID}.bloque`]: b?.raison === t.dataset.raison ? null : { raison: t.dataset.raison, rounds: Number(t.dataset.rounds) } }); },
      fermer(_e, t) { return M.fermerBlessure(this.vampire, t.dataset.id); },
      ajouter(_e, t) { return ajouter(this.vampire, t.dataset.type); },
      tirer() { return tirer(this.vampire); },
      utiliser(_e, t) { return this.#jouer(() => this.vampire.castSpell(this.vampire.items.get(t.dataset.id)), this.vampire.items.get(t.dataset.id)?.name); },
      combiner() { const [a, b] = ["donA", "donB"].map(n => this.vampire.items.get(this.element.querySelector(`[name="${n}"]`).value)); return a === b ? prevenir("Choisis deux dons différents.") : this.#jouer(() => M.utiliserDevotion(this.vampire, [a, b]), "Dévotion"); },
      fiche(_e, t) { return this.vampire.items.get(t.dataset.id)?.sheet.render({ force: true }); },
      ancien(_e, t) { return changerAncien(this.vampire, Number(t.dataset.n)); },
      detruire() { return DialogV2.confirm({ window: { title: "Détruire son corps" }, content: "<p>Tête tranchée ou corps en cendres : il perd tout son sang et ne revient que dans plusieurs semaines. Continuer ?</p>", rejectClose: false }).then(ok => ok && M.detruire(this.vampire)); },
      semaine() { return M.retirerSemaine(this.vampire); }, revenir() { return M.revenir(this.vampire); },
      lune() { return game.settings.set(ID, "pleineLune", !M.pleineLune()); },
      debout() { return M.resterDebout(this.vampire); }
    }
  };
  /* Pas de propriété « actor » : d'autres modules prendraient cette fenêtre pour une fiche. */
  constructor(actor, options = {}) { super({ ...options, id: `dmv-${actor.uuid.replace(/[^\w-]/g, "-")}` }); this.vampire = actor; }
  get title() { return `Sang : ${this.vampire.name}`; }
  /** Dépense l'action du round comme le fait la barre du système. */
  async #jouer(agir, nom) {
    const force = !!(this.vampire._inActiveCombat && this.vampire._isMyTurn), r = await agir();
    if (!r) return;
    return r.fullRound ? this.vampire.recordFullRound?.(nom, { force }) : this.vampire.spendActionSlot?.(nom, { force });
  }
  async _renderHTML() {
    const a = this.vampire, s = M.situation(a);
    if (!s) return "<p>Cet acteur n’est pas un vampire supérieur.</p>";
    const { v } = s, off = !a.isOwner, cout = R.coutRegeneration(s.etat, v, s.gratuit), places = placesLibres(a), peut = R.sursaut(s), b = a.flags?.[ID]?.bloque, dons = M.donsDe(a), blessures = a.items.filter(i => i.type === "criticalWound"), d = a.flags?.[ID]?.detruit;
    const tete = `<header>${jauge("sang", "Sang (END)", s.end, s.maxEnd)}${jauge("vie", "PS", s.ps, s.max)}
      <p class="dmv-etat dmv-${s.etat}"><strong>${R.NOMS_ETATS[s.etat]}</strong> ${cout === null ? "" : `· régénère ${R.vitesse(v)} PS par round, ${cout ? `${cout} END` : "sans coût"}`}${b ? ` · bloqué : ${esc(b.raison)}` : ""}${s.end <= 0 && !d ? " · exsangue, -2 à tout" : ""}</p></header>`;
    if (d) return `${tete}<section><h3>Corps détruit</h3><p>Retour dans ${d.semaines} semaine(s).</p><div class="dmv-ligne">${btn("semaine", "Une personne saignée : -1 semaine", { off })}${btn("revenir", "Revenir maintenant", { off: !game.user.isGM })}</div></section>`;
    const ligneDon = i => { const f = M.fiche(a, i); return `<li><img src="${esc(i.img)}" alt=""><button type="button" class="dmv-nom" data-action="fiche" data-id="${i.id}">${esc(i.name)}</button><small>${i.flags[ID].sort ? "sort" : R.VERSIONS[f.version]}${f.m.passif ? "" : ` · ${f.m.cout} END`}</small>${f.m.passif ? "" : btn("utiliser", "Utiliser", { data: { id: i.id }, off })}</li>`; };
    const nouveau = (n, type, nom) => n ? btn("ajouter", `${nom} : ${n} à choisir`, { data: { type }, off, icone: "fa-plus" }) : "";
    const formes = Object.entries(R.FORMES).filter(([, f]) => v[f.cle]).map(([k, f]) => btn("forme", f.nom, { data: { forme: k }, actif: !!forme(a, k), off, aide: `SD ${f.sd}, ${R.coutForme(k, v, "cout")} END${f.parRound ? `, puis ${R.coutForme(k, v, "parRound")} par round` : ""}` })).join("");
    const melables = dons.filter(i => !M.fiche(a, i).m.passif), option = i => `<option value="${i.id}">${esc(i.name)}</option>`, options = melables.map(option).join("");
    return `${tete}
      <section><h3>Sang</h3><div class="dmv-ligne"><label>Sursaut <input type="number" name="sursaut" min="1" max="${Math.max(1, peut)}" value="${Math.max(1, peut)}"></label>${btn("sursaut", "Brûler", { off: off || !peut, aide: "1 END rend 1 PS" })}${btn("regenerer", "Régénérer", { off, aide: "Hors combat : paie jusqu’à être soigné ou à sec" })}${btn("repos", "Nuit de repos", { off })}</div>
      <div class="dmv-ligne"><label>Victime <select name="victime"><option value="">selon la cible</option>${Object.entries(R.VICTIMES).filter(([, x]) => x.mult).map(([k, x]) => `<option value="${k}">${x.nom} (x${x.mult})</option>`).join("")}</select></label>${btn("boire", `Boire ${R.armes(v.sang).sangBu}`, { off, icone: "fa-droplet" })}${M.repas(a) ? btn("cesser", "Lâcher la proie", { off, actif: true }) : btn("proie", "Mordre la proie immobilisée", { off })}</div></section>
      ${blessures.length ? `<section><h3>Blessures critiques</h3><ul class="dmv-liste">${blessures.map(w => { const i = R.blessure(w.system.criticalLevel); return `<li><img src="${esc(w.img)}" alt=""><span>${esc(w.name)}</span><small>${i.nom}, ${w.system.state === "unstabilized" ? `se stabilise : ${w.flags?.[ID]?.rounds ?? 0} / ${i.stabilisation} rounds` : "stabilisée"}</small>${btn("fermer", `Refermer : ${i.cout} END`, { data: { id: w.id }, off })}</li>`; }).join("")}</ul></section>` : ""}
      <section><h3>Capacités</h3><div class="dmv-ligne">${formes}${v.brume ? btn("brume", "Brume en défense", { off, aide: "Contre une attaque physique, à la place de l’esquive : 10 END" }) : ""}${v.celerite ? btn("celerite", "Célérité", { off, aide: "10 END, contre RÉF x 3 de la cible" }) : ""}${v.corps ? btn("imparable", "Attaque imparable", { off, actif: !!a.flags?.[ID]?.imparable, aide: "5 END à la prochaine attaque naturelle : ne peut pas être parée" }) : ""}${s.ps <= 0 && v.chair ? btn("debout", `Rester debout (SD ${R.sdDebout(s.ps)})`, { off }) : ""}</div>
      <div class="dmv-ligne"><span>Masque</span>${R.MASQUE.map(([t, sd], i) => btn("masque", `SD ${sd}`, { data: { i }, off, aide: t })).join("")}</div>
      <div class="dmv-ligne"><span>Blocages</span>${btn("bloquer", "Poussière de lune", { data: { raison: "Poussière de lune", rounds: 20 }, actif: b?.raison === "Poussière de lune", off })}${btn("bloquer", "Sang noir", { data: { raison: "Sang noir", rounds: -1 }, actif: b?.raison === "Sang noir", off })}${game.user.isGM ? btn("lune", "Pleine lune", { actif: M.pleineLune() }) : ""}</div></section>
      <section><h3>Dons du sang</h3><div class="dmv-ligne">${nouveau(places.dons, "dons", "Dons")}${places.dons ? btn("tirer", "Tirer un don", { off, icone: "fa-dice" }) : ""}${nouveau(places.primordiaux, "primordiaux", "Version primordiale")}${nouveau(places.sorts, "sorts", "Sorts de sang")}${nouveau(places.devotions, "devotions", "Dévotions")}</div>
      <ul class="dmv-liste">${[...dons.toSorted(parNom), ...M.sortsDe(a).toSorted(parNom)].map(ligneDon).join("") || "<li>Aucun don pour l’instant.</li>"}${M.devotionsDe(a).toSorted(parNom).map(i => `<li><img src="${esc(i.img)}" alt=""><button type="button" class="dmv-nom" data-action="fiche" data-id="${i.id}">${esc(i.name)}</button><small>dévotion</small>${btn("utiliser", "Utiliser", { data: { id: i.id }, off })}</li>`).join("")}</ul>
      ${v.devotion && dons.length > 1 ? `<div class="dmv-ligne"><label>Mêler <select name="donA">${options}</select></label><label>et <select name="donB">${melables.toReversed().map(option).join("")}</select></label>${btn("combiner", "En une action", { off })}</div>` : ""}</section>
      ${v.ancien || R.peutDevenirAncien(v) ? `<section><h3>Sang de l’Ancien : ${v.ancien}</h3><p>EMP perdue : ${perteEMP(v)}.${(Number(a._source.system.stats.emp.value) || 0) - perteEMP(v) <= 0 ? " <strong>Il n’a plus rien d’un homme : il devient un PNJ.</strong>" : ""}</p><div class="dmv-ligne">${btn("ancien", "-1", { data: { n: -1 }, off })}${btn("ancien", "+1", { data: { n: 1 }, off })}</div></section>` : ""}
      <footer class="dmv-ligne">${btn("detruire", "Corps détruit", { off })}</footer>`;
  }
  _replaceHTML(html, contenu) { const haut = contenu.scrollTop; contenu.innerHTML = html; contenu.scrollTop = haut; }
}
/* Un jet dure quelques secondes : un second clic pendant ce temps ne doit pas faire payer deux fois. */
for (const [nom, agir] of Object.entries(PanneauSang.DEFAULT_OPTIONS.actions)) PanneauSang.DEFAULT_OPTIONS.actions[nom] = async function (...a) {
  if (this.occupe) return;
  this.occupe = true;
  try { return await agir.apply(this, a); } finally { this.occupe = false; }
};
export function ouvrir(actor) {
  if (!estVampire(actor)) return prevenir("Choisis un vampire supérieur.");
  const id = `dmv-${actor.uuid.replace(/[^\w-]/g, "-")}`, deja = foundry.applications.instances.get(id);
  if (deja) { deja.bringToFront(); return deja; }
  return new PanneauSang(actor).render({ force: true });
}
export function rafraichir(actor) { foundry.applications.instances.get(`dmv-${actor?.uuid?.replace(/[^\w-]/g, "-")}`)?.render(); }
