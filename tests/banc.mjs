/* Banc d'essai : charge le vrai code commun de Foundry et les vrais modèles de Death March.
 * Les chemins se règlent par variables d'environnement si l'installation est ailleurs. */
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ici = dirname(fileURLToPath(import.meta.url)), donnees = resolve(ici, "../../..");
export const FOUNDRY = process.env.FOUNDRY_APP ?? resolve(donnees, "../App/resources/app"), SYSTEME = process.env.DEATH_MARCH ?? join(donnees, "systems/witcher-ttrpg-death-march");
export const disponible = existsSync(join(FOUNDRY, "common/server.mjs")) && existsSync(join(SYSTEME, "system.json"));
const url = p => pathToFileURL(p).href;
export async function monter() {
  const f = await import(url(join(FOUNDRY, "common/server.mjs")));
  globalThis.foundry = { ...f, utils: { ...f.utils, getRoute: p => p, escapeHTML: f.utils.escapeHTML ?? String }, applications: { api: { ApplicationV2: class {}, DialogV2: class {} }, instances: new Map() } };
  globalThis.CONST = f.CONST;
  globalThis.Hooks = { on() {}, once() {}, callAll() {}, call() { return true; } };
  globalThis.game = { system: { id: "witcher-ttrpg-death-march" }, settings: { get: () => false }, i18n: { localize: k => k, format: k => k }, time: { worldTime: 0 }, user: {}, users: {}, actors: [], modules: new Map(), items: [] };
  globalThis.ui = {}; globalThis.Handlebars = { escapeExpression: String };
  globalThis.CONFIG = { Actor: { dataModels: {} }, Item: { dataModels: {} }, ActiveEffect: { dataModels: {} }, ChatMessage: { dataModels: {} }, statusEffects: [] };
  for (const c of ["Actor", "Item", "ActiveEffect", "Combat", "ChatMessage", "JournalEntryPage", "Application", "FormApplication", "Roll", "Dialog"]) globalThis[c] ??= class {};
  const M = async p => import(url(join(SYSTEME, "module", p)));
  const { WITCHER, compileActionsToChanges } = await M("setup/config.mjs");
  CONFIG.WITCHER = WITCHER;
  const [{ CharacterData }, { RaceData }, { ProfessionData }, { SpellData }, { WeaponData }] = await Promise.all(["data/actor/character.mjs", "data/item/race.mjs", "data/item/profession.mjs", "data/item/spell.mjs", "data/item/weapon.mjs"].map(M));
  return { f, CharacterData, modeles: { race: RaceData, profession: ProfessionData, spell: SpellData, weapon: WeaponData }, compileActionsToChanges, M };
}
