/* Reconstruit packs/vampire à partir de scripts/objets.mjs. Foundry doit être fermé, ou le module inactif.
 *   node outils/compendium.mjs */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FOUNDRY, monter } from "../tests/banc.mjs";
import { catalogue } from "../scripts/objets.mjs";
const { ClassicLevel } = createRequire(join(FOUNDRY, "package.json"))("classic-level"), dossier = fileURLToPath(new URL("../packs/vampire", import.meta.url));
const id = s => createHash("sha1").update(`dmv:${s}`).digest("hex").slice(0, 16);
const b = await monter();
game.release = { version: "14.363", generation: 14, build: 363 }; game.system.version = "1.5.3"; CONFIG.Item.dataModels = b.modeles; game.system.documentTypes = { ActiveEffect: {}, Item: Object.fromEntries(Object.keys(b.modeles).map(k => [k, {}])) }; game.model = { ActiveEffect: { base: {} }, Item: Object.fromEntries(Object.keys(b.modeles).map(k => [k, {}])) };
rmSync(dossier, { recursive: true, force: true });
const db = new ClassicLevel(dossier, { keyEncoding: "utf8", valueEncoding: "json" });
await db.open();
const lot = db.batch(), stats = { coreVersion: "14.363", systemId: "witcher-ttrpg-death-march", systemVersion: "1.5.3" };
let n = 0, m = 0;
for (const [i, [titre, objets]] of catalogue().entries()) {
  const folder = id(`dossier:${titre}`);
  lot.put(`!folders!${folder}`, { _id: folder, name: titre, type: "Item", sorting: "m", sort: (i + 1) * 100000, color: "#6d1a1a", folder: null, description: "", flags: {}, _stats: stats });
  for (const [j, o] of objets.entries()) {
    const _id = id(`${o.type}:${o.name}:${o.system.class ?? ""}`), effets = (o.effects ?? []).map(e => ({ ...e, _id: id(`${_id}:${e.name}`), _stats: stats })), doc = { ...o, _id, folder, sort: (j + 1) * 100000, ownership: { default: 0 }, _stats: stats };
    new foundry.documents.BaseItem({ ...doc, effects: effets.map(({ _stats, ...e }) => e) }, { strict: true });          // refuse tout document invalide
    lot.put(`!items!${_id}`, { ...doc, effects: effets.map(e => e._id) }); n++;
    for (const e of effets) { lot.put(`!items.effects!${_id}.${e._id}`, e); m++; }
  }
}
await lot.write(); await db.compactRange("!", "~"); await db.close();
console.log(`${n} objets, ${m} effets`);
