import { getCurrentUser } from "../../../../lib/auth";
import { getOrCreateKey } from "../../../../lib/accountStore";

// Plugin SWEX personale, già compilato con la chiave del giocatore: a ogni
// login nel gioco manda al sito mostri, rune, artefatti e team salvati (solo quelli).
export async function GET(request) {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") return new Response("Non autorizzato.", { status: 401 });
  const key = await getOrCreateKey(user.id);
  const site = new URL(request.url).origin;
  const js = PLUGIN.replace("__SITE__", site).replace("__KEY__", key).replace("__NICK__", String(user.nickname || "").replace(/[^\w .-]/g, ""));
  return new Response(js, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Content-Disposition": 'attachment; filename="HuntersWarsAccount.js"',
      "Cache-Control": "no-store",
    },
  });
}

const PLUGIN = String.raw`// Plugin SWEX "HuntersWarsAccount" per __NICK__ (Hunters Wars Hub).
// A ogni login nel gioco manda al sito SOLO i tuoi mostri, rune, artefatti e team salvati
// (niente altro del profilo), così su ATK Deck "Dal mio account" è sempre
// aggiornato.
//
// INSTALLAZIONE: copia questo file nella cartella "plugins" di SW Exporter e
// riavvia SWEX. Fatto. Non condividerlo: dentro c'è la tua chiave personale
// (vale solo per aggiornare il TUO account; dal sito puoi cambiarla).
const SITE_URL = "__SITE__";
const ACCOUNT_KEY = "__KEY__";

const https = require("https");
const http = require("http");
const { URL } = require("url");

const arr = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
function compactAccount(d) {
  const runes = {};
  const addRune = (r) => {
    if (!r || !r.rune_id) return;
    runes[r.rune_id] = { id: r.rune_id, set: r.set_id, slot: r.slot_no, cls: r.class, up: r.upgrade_curr,
      pri: r.pri_eff, pre: r.prefix_eff, sec: r.sec_eff, on: r.occupied_type === 1 ? r.occupied_id : null };
  };
  const arts = {};
  const addArt = (a) => { if (a && a.rid) arts[a.rid] = { id: a.rid, t: a.type, k: a.type === 1 ? a.attribute : a.unit_style, m: (a.pri_effect || [])[0], v: (a.pri_effect || [])[1],
    s: arr(a.sec_effects).map((e) => [e[0], e[1]]), up: a.level, on: a.occupied_id || null }; };
  const units = [];
  for (const u of arr(d.unit_list)) {
    const ur = arr(u.runes);
    for (const r of ur) addRune(r);
    for (const a of arr(u.artifacts)) addArt(a);
    units.push({ id: u.unit_id, mid: u.unit_master_id, el: u.attribute, arts: arr(u.artifacts).map((a) => a.rid), lvl: u.unit_level, cls: u.class,
      con: u.con, atk: u.atk, def: u.def, spd: u.spd, res: u.resist, acc: u.accuracy, cr: u.critical_rate, cd: u.critical_damage,
      runes: ur.map((r) => r.rune_id),
      artifacts: arr(u.artifacts).map((a) => ({ pri_effect: a.pri_effect })),
      relics: arr(u.relics).map((a) => ({ pri_effect: a.pri_effect })) });
  }
  for (const r of arr(d.runes)) addRune(r);
  for (const a of arr(d.artifacts)) addArt(a);
  const siegeDef = {}, siegeArt = {};
  for (const deck of arr(d.guildsiege_defense_deck_equip_list)) for (const eq of arr(deck && deck.equip)) {
    for (const rid of arr(eq.rune_id_list)) siegeDef[rid] = eq.unit_id;
    for (const rid of arr(eq.artifact_id_list)) siegeArt[rid] = eq.unit_id;
  }
  const decks = arr(d.deck_list).map((k) => ({ t: k && k.deck_type, u: arr(k && k.unit_id_list).filter(Boolean), e: arr(k && k.equip).map((q) => [q.unit_id, arr(q.rune_id_list), arr(q.artifact_id_list)]) }));
  const used = {};
  const mark = (equip) => { for (const eq of arr(equip)) for (const rid of arr(eq && eq.rune_id_list)) used[rid] = (used[rid] || 0) + 1; };
  for (const dk of arr(d.deck_list)) mark(dk && dk.equip);
  for (const deck of arr(d.guildsiege_defense_deck_equip_list)) mark(deck && deck.equip);
  mark(d.defense_deck_info && d.defense_deck_info.equip);
  mark(d.server_arena_defense_deck_info && d.server_arena_defense_deck_info.equip);
  return { v: 1, wizard: (d.wizard_info && d.wizard_info.wizard_name) || null, at: Date.now(), units, runes, siegeDef, used, arts, siegeArt, decks, relics: arr(d.relics).map((r) => (r && r.pri_effect) || []) };
}

function post(body) {
  return new Promise((resolve, reject) => {
    const u = new URL(SITE_URL + "/api/ingest/account");
    const data = JSON.stringify(body);
    const lib = u.protocol === "http:" ? http : https;
    const req = lib.request({ method: "POST", hostname: u.hostname, port: u.port || undefined, path: u.pathname, family: 4, agent: false,
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data), "x-account-key": ACCOUNT_KEY } }, (res) => {
      let buf = "";
      res.on("data", (c) => (buf += c));
      res.on("end", () => {
        let json = null; try { json = JSON.parse(buf); } catch (e) {}
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(json || {});
        else reject(new Error("HTTP " + res.statusCode + " " + ((json && json.error) || buf.slice(0, 120))));
      });
    });
    req.setTimeout(30000, () => req.destroy(new Error("nessuna risposta dal sito")));
    req.on("error", reject);
    req.write(data);
    req.end();
  });
}

module.exports = {
  defaultConfig: { enabled: true },
  defaultConfigDetails: {},
  pluginName: "HuntersWarsAccount",
  pluginDescription: "Aggiorna da solo il tuo account (mostri e rune) su Hunters Wars Hub, per ATK Deck.",
  init(proxy, config) {
    const log = (type, message) => { try { proxy.log({ type, source: "plugin", name: "HuntersWarsAccount", message }); } catch (e) { console.log("[HuntersWarsAccount] " + message); } };
    const isEnabled = () => { try { return config.Config.Plugins["HuntersWarsAccount"].enabled !== false; } catch (e) { return true; } };
    proxy.on("apiCommand", (req, resp) => {
      if (!resp || resp.command !== "HubUserLogin" || !isEnabled()) return;
      try {
        const account = compactAccount(resp);
        post({ account })
          .then((r) => log("success", "Account aggiornato su Hunters Wars Hub (" + ((r.meta && r.meta.runes) || "?") + " rune)."))
          .catch((e) => log("error", "Aggiornamento account fallito: " + (e && e.message ? e.message : e)));
      } catch (e) { log("error", "Lettura account fallita: " + e.message); }
    });
  },
};
`;
