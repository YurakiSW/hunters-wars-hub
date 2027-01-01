// Salvataggio di "I miei team" (Flora, 1/1/2027). Ogni team è del suo autore:
//  - privato finché non lo condivide (il link lo apre solo chi ha l'account);
//  - "proponi": una copia ferma va in Admin > Da approvare. Approvata, diventa un
//    deck di ATK Deck (attacco) o una difesa consigliata di Def Builds (difesa), e da
//    lì non dipende più dal team: se l'autore lo cambia, lo ripropone e si aggiorna.
import { randomBytes } from "crypto";
import { redis } from "./redis";
import { cleanTeam, publicView, toDeck, notReady } from "./teamModel";
import { findUnknownMonster } from "./monsters";
import { createDeckFromScratch, updateDeck, getDeck } from "./decks";

const T = (id) => `myteam:${id}`;
const OF = (uid) => `myteams:of:${uid}`;
const PENDING = "myteams:pending";
const DEF_IDS = "defteam:ids";
const DEF = (id) => `defteam:${id}`;
const MAX_TEAMS = 80;

const newId = () => randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "x");
const err = (error, status = 400) => ({ error, status });

export async function listTeams(userId) {
  const ids = await redis.smembers(OF(userId));
  if (!ids.length) return [];
  return (await redis.mget(...ids.map(T))).filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getTeam(id) {
  return /^[\w-]{4,40}$/.test(id || "") ? (await redis.get(T(id))) || null : null;
}

export async function createTeam(user, data) {
  if ((await redis.scard(OF(user.id))) >= MAX_TEAMS) return err(`Hai già ${MAX_TEAMS} team: eliminane qualcuno.`);
  const now = Date.now();
  const team = { id: newId(), ownerId: user.id, ownerNickname: user.nickname, shared: false, createdAt: now, updatedAt: now, ...cleanTeam(data) };
  await redis.set(T(team.id), team);
  await redis.sadd(OF(user.id), team.id);
  return { team };
}
export async function saveTeam(team, data) {
  const next = { ...team, ...cleanTeam(data), updatedAt: Date.now() };
  await redis.set(T(team.id), next);
  return { team: next };
}
export async function deleteTeam(team) {
  await redis.del(T(team.id));
  await redis.srem(OF(team.ownerId), team.id);
  await redis.srem(PENDING, team.id);
}
export async function deleteTeamsOf(userId) {
  for (const t of await listTeams(userId)) await deleteTeam(t);
  await redis.del(OF(userId));
}
export async function setShared(team, shared) {
  const next = { ...team, shared };
  await redis.set(T(team.id), next);
  return { team: next };
}

// ------------------------------------------------------------- proposta
export async function propose(team) {
  const miss = notReady(team);
  if (miss) return err(miss);
  const unknown = await findUnknownMonster(team.units.map((u) => u.name));
  if (unknown !== null) return err(`"${unknown}" non è un mostro riconosciuto.`);
  const proposal = { status: "pending", at: Date.now(), snap: publicView(team), publicId: team.proposal?.publicId || null };
  const next = { ...team, proposal };
  await redis.set(T(team.id), next);
  await redis.sadd(PENDING, team.id);
  return { team: next };
}
export async function withdraw(team) {
  const publicId = team.proposal?.publicId || null;
  const next = { ...team, proposal: publicId ? { status: "approved", publicId, at: team.proposal.at } : null };
  await redis.set(T(team.id), next);
  await redis.srem(PENDING, team.id);
  return { team: next };
}
export async function listPending() {
  const ids = await redis.smembers(PENDING);
  if (!ids.length) return [];
  return (await redis.mget(...ids.map(T)))
    .filter((t) => t?.proposal?.status === "pending")
    .map((t) => ({ id: t.id, at: t.proposal.at, update: !!t.proposal.publicId, author: t.ownerNickname, team: t.proposal.snap }))
    .sort((a, b) => a.at - b.at);
}
export async function review(team, { ok, reason, by }) {
  if (team.proposal?.status !== "pending") return err("Questo team non è più in attesa.", 409);
  const { snap } = team.proposal;
  let { publicId } = team.proposal;
  if (ok) publicId = await publish(team, snap, publicId);
  const proposal = ok
    ? { status: "approved", at: Date.now(), by, publicId }
    : { status: "rejected", at: Date.now(), by, publicId, reason: String(reason || "").trim().slice(0, 300) };
  const next = { ...team, proposal };
  await redis.set(T(team.id), next);
  await redis.srem(PENDING, team.id);
  return { team: next };
}

// La scheda pubblica: nuova, o aggiornata se c'è ancora quella di prima.
async function publish(team, snap, publicId) {
  const body = toDeck(snap);
  if (snap.kind === "def") {
    const old = publicId ? await redis.get(DEF(publicId)) : null;
    const id = old?.id || newId();
    await redis.set(DEF(id), { ...old, ...body, id, fromTeam: team.id, buildName: snap.name || "", authorId: team.ownerId, authorNickname: team.ownerNickname, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now() });
    await redis.sadd(DEF_IDS, id);
    return id;
  }
  const { req, ...rest } = body;
  const old = publicId ? await getDeck(publicId) : null;
  if (old) {
    await updateDeck(old.id, { ...rest, req, buildName: snap.name || "", authorId: team.ownerId, authorNickname: team.ownerNickname });
    return old.id;
  }
  const deck = await createDeckFromScratch({ ...rest, authorId: team.ownerId, authorNickname: team.ownerNickname });
  await updateDeck(deck.id, { req, fromTeam: team.id, buildName: snap.name || "" });
  return deck.id;
}

// ------------------------------------------------------------- difese consigliate
export async function listDefTeams() {
  const ids = await redis.smembers(DEF_IDS);
  if (!ids.length) return [];
  return (await redis.mget(...ids.map(DEF))).filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function deleteDefTeam(id) {
  await redis.del(DEF(id));
  await redis.srem(DEF_IDS, id);
}
