import { ID, SYSTEME } from "./regles.mjs";
import { effetsActifs, estVampire, installer, installerMagie, installerRepos } from "./correctifs.mjs";
import * as M from "./moteur.mjs";

const actif = () => game.system.id === SYSTEME;
const panneau = () => import("./panneau.mjs");
const ouvrir = async actor => (await panneau()).ouvrir(actor);
const choisi = () => canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character;
const moi = userId => userId === game.user.id;
const sans = f => (...a) => Promise.resolve(f(...a)).catch(e => console.error(ID, e));

Hooks.once("init", () => {
  if (!actif()) return;
  game.settings.register(ID, "pleineLune", { name: "Pleine lune", hint: "+2 aux jets de don et double d’END au repos pour les vampires supérieurs.", scope: "world", config: true, type: Boolean, default: false, onChange: () => game.actors.filter(estVampire).forEach(async a => (await panneau()).rafraichir(a)) });
  game.settings.register(ID, "automatique", { name: "Régénération et sang automatiques", hint: "Au début du tour de chaque vampire et quand le temps du monde avance.", scope: "world", config: true, type: Boolean, default: true });
  game.settings.register(ID, "bouton", { name: "Bouton du panneau à l’écran", hint: "Affiche la réserve de sang du vampire sélectionné. Le bouton se déplace à la souris.", scope: "client", config: true, type: Boolean, default: true, onChange: majBouton });
  game.settings.register(ID, "position", { scope: "client", config: false, type: Object, default: { x: 120, y: 120 } });
  game.keybindings.register(ID, "panneau", { name: "Ouvrir le panneau du sang", editable: [{ key: "KeyB", modifiers: ["Shift"] }], onDown: () => { const a = choisi(); if (estVampire(a)) { ouvrir(a); return true; } return false; } });
  game.modules.get(ID).api = { ouvrir, moteur: M, regles: () => import("./regles.mjs"), objets: () => import("./objets.mjs") };
});
/* Après l'init du système, avant la première préparation des acteurs : « setup » arrive trop tard. */
Hooks.once("i18nInit", () => { if (actif()) installer({ utiliser: M.utiliser, avantAttaque: M.avantAttaque, prevenir: M.prevenir }); });

Hooks.once("ready", () => {
  if (!actif()) return;
  installerRepos(M.repos); installerMagie(M.groupesMagie);
  game.socket.on(`module.${ID}`, sans(M.recevoir));
  majBouton();

  /* Le système étourdit à 0 END : on neutralise sa bascule pour les vampires. */
  Hooks.on("preUpdateActor", (actor, changes) => {
    const ds = changes?.system?.derivedStats;
    if (!ds || !estVampire(actor)) return;
    if (ds.sta?.value !== undefined) actor._preStaDepleted = Number(ds.sta.value) === 0;
    if (ds.hp?.value !== undefined) actor._dmvPS = Number(actor.system.derivedStats.hp.value) || 0;
  });
  Hooks.on("updateActor", sans(async (actor, changes, _o, userId) => {
    if (!estVampire(actor)) return;
    (await panneau()).rafraichir(actor); majBouton();
    const ds = changes?.system?.derivedStats, avant = actor._dmvPS; delete actor._dmvPS;
    if (!moi(userId) || (ds?.hp?.value === undefined && ds?.sta?.value === undefined)) return;
    if (ds.hp?.value < avant) {
      await M.coupRecu(actor);
      const debout = effetsActifs(actor).find(e => e.flags[ID].debout); if (debout && ds.hp.value <= 0) await debout.delete();
    }
    await M.suivreEtats(actor);
  }));

  /* Les armes suivent les niveaux et les effets. */
  const suivre = sans(async (doc, userId, options) => { const a = doc?.parent; if (moi(userId) && a?.documentName === "Actor" && estVampire(a)) await M.accorderArmes(a, options); });
  Hooks.on("createItem", sans(async (item, _o, userId) => {
    if (item.type === "profession" || item.flags?.[ID]) await suivre(item, userId);
    const a = item.parent;
    if (item.type === "criticalWound" && moi(userId) && estVampire(a) && M.repas(a)) { await M.finirRepas(a); await M.dire(a, "<p>La blessure critique le force à lâcher sa proie.</p>", { titre: "Boire" }); }
  }));
  Hooks.on("updateItem", (item, changes, _o, userId) => { if (item.type === "profession") suivre(item, userId); });
  Hooks.on("createActor", sans(async (actor, _o, userId) => { if (moi(userId) && estVampire(actor)) await M.accorderArmes(actor); }));
  for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, sans(async item => { if (estVampire(item.parent)) (await panneau()).rafraichir(item.parent); }));
  const surEffet = sans(async (effet, _o, userId) => {
    const a = effet.parent;
    if (a?.documentName !== "Actor") return;
    if (estVampire(a)) {
      if (moi(userId) && effet.flags?.[ID]) await M.accorderArmes(a, { creer: false });
      if (moi(userId) && effet.statuses?.has("stunned") && a.statuses.has("stunned") && M.repas(a)) await M.finirRepas(a);
      (await panneau()).rafraichir(a);
    }
  });
  Hooks.on("createActiveEffect", surEffet); Hooks.on("deleteActiveEffect", surEffet);
  Hooks.on("createActiveEffect", effet => { if (game.user.isActiveGM && effet.parent?.documentName === "Actor" && effet.statuses?.has("pinned")) setTimeout(sans(() => M.proposerMorsure(effet.parent)), 500); });

  Hooks.on("combatTurnChange", sans(async (combat, avant, maintenant) => {
    if (!game.user.isActiveGM || !game.settings.get(ID, "automatique")) return;
    if (avant && (maintenant.round < avant.round || (maintenant.round === avant.round && maintenant.turn < avant.turn))) return;   // retour en arrière
    const a = combat.combatant?.actor;
    if (estVampire(a)) await M.debutDeTour(a, `${combat.id}:${combat.round}`);
  }));
  const reste = new Map();
  Hooks.on("updateWorldTime", sans(async (temps, dt) => {
    if (!game.user.isActiveGM || !(dt > 0) || !game.settings.get(ID, "automatique")) return;
    for (const a of game.actors.filter(estVampire)) {
      if (game.combats.some(c => c.started && c.combatants.some(x => x.actor === a))) continue;
      const total = (reste.get(a.id) ?? 0) + dt;
      if (total < 60) { reste.set(a.id, total); continue; }                          // une écriture par minute au plus
      reste.set(a.id, 0);
      await M.tempsPasse(a, temps, total);
    }
  }));
  Hooks.on("updateChatMessage", sans(async (message, changes) => { if (game.user.isActiveGM && changes.content !== undefined) await M.suivreAttaque(message); }));
});

const ACTIONS = {
  panneau: a => ouvrir(a), sursaut: async a => { const n = await foundry.applications.api.DialogV2.wait({ window: { title: "Sursaut" }, content: `<label>END à brûler <input type="number" name="n" min="1" value="${(await import("./regles.mjs")).sursaut(M.situation(a))}" autofocus></label>`, rejectClose: false, buttons: [{ action: "ok", label: "Brûler", default: true, callback: (_e, b) => Number(b.form.elements.n.value) }] }); if (Number(n) > 0) return M.sursauter(a, Number(n)); },
  debout: a => M.resterDebout(a), brume: a => M.poserForme(a, "brume"), proie: async (a, d) => M.mordreProie(a, await fromUuid(d.cible)), effets: (a, d) => M.appliquer(a, d)
};
Hooks.on("renderChatMessageHTML", (_message, html) => {
  for (const b of html.querySelectorAll("button[data-dmv]")) b.addEventListener("click", sans(async () => {
    const d = { ...b.dataset };
    if (d.dmv === "resister") return M.resister(d);
    const a = await fromUuid(d.acteur);
    if (!a?.isOwner) return M.prevenir("Ce vampire n’est pas à toi.");
    b.disabled = true;
    try { await ACTIONS[d.dmv]?.(a, d); } finally { b.disabled = false; }
  }));
});
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => { const a = app.document; if (a?.documentName === "Actor" && estVampire(a)) controls.push({ icon: "fa-solid fa-droplet", label: "Panneau du sang", action: "dmvPanneau", onClick: () => ouvrir(a) }); });

/* ── Bouton flottant ─────────────────────────────────────────────────── */
function majBouton() {
  if (!game.ready) return;
  const a = choisi(), s = game.settings.get(ID, "bouton") && estVampire(a) && a.isOwner ? M.situation(a) : null;
  let b = document.getElementById("dmv-bouton");
  if (!s) return b?.remove();
  if (!b) {
    b = document.createElement("button"); b.id = "dmv-bouton"; b.type = "button";
    const { x, y } = game.settings.get(ID, "position");
    Object.assign(b.style, { left: `${Math.min(x, innerWidth - 90)}px`, top: `${Math.min(y, innerHeight - 50)}px` });
    let depart = null;
    b.addEventListener("pointerdown", e => { depart = { x: e.clientX - b.offsetLeft, y: e.clientY - b.offsetTop, bouge: false }; b.setPointerCapture(e.pointerId); });
    b.addEventListener("pointermove", e => { if (!depart) return; const nx = e.clientX - depart.x, ny = e.clientY - depart.y; if (!depart.bouge && Math.hypot(nx - b.offsetLeft, ny - b.offsetTop) < 5) return; depart.bouge = true; b.style.left = `${nx}px`; b.style.top = `${ny}px`; });
    b.addEventListener("pointerup", () => { const d = depart; depart = null; if (d?.bouge) game.settings.set(ID, "position", { x: b.offsetLeft, y: b.offsetTop }); else ouvrir(choisi()); });
    b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(choisi()); } });
    document.body.append(b);
  }
  b.className = `dmv-${s.etat}`; b.title = `${a.name} : ouvrir le panneau du sang`;
  b.innerHTML = `<i class="fa-solid fa-droplet" inert></i> ${s.end} / ${s.maxEnd}`;
}
Hooks.on("controlToken", () => { if (actif()) majBouton(); });
