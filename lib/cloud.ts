import { supabase } from "./supabase";
import type { AppData, Match, Team, Tournament } from "./types";

/** Cloud adapter over Supabase. Entity state is jsonb; matches carry a
 *  teams snapshot so the public live page renders without extra reads. */

export interface MatchAccess { owner: boolean; role: "scorer" | "viewer" | null; slug: string | null }
const access = new Map<string, MatchAccess>();
export const matchAccess = (id: string) => access.get(id) ?? null;
/** Tournament room access: owner (created it) vs member (joined by code). */
const tourAccess = new Map<string, "owner" | "viewer" | "scorer">();
export const tournamentAccess = (id: string) => tourAccess.get(id) ?? null;
export const liveSlug = (id: string) => access.get(id)?.slug ?? id;

const slugFor = (id: string) => id.toLowerCase().replace(/[^a-z0-9-]/g, "");

export async function cloudLoad(userId: string): Promise<AppData> {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const [teams, tours, own, members] = await Promise.all([
    sb.from("wl_teams").select("id,state").eq("owner_id", userId),
    sb.from("wl_tournaments").select("id,state,slug").eq("owner_id", userId),
    sb.from("wl_matches").select("id,state,slug").eq("owner_id", userId),
    sb.from("wl_match_members").select("match_id,role").eq("user_id", userId),
  ]);
  for (const r of [teams, tours, own, members]) if (r.error) throw r.error;
  const data: AppData = {
    teams: (teams.data ?? []).map((r) => r.state as Team),
    tournaments: (tours.data ?? []).map((r) => r.state as Tournament),
    matches: [],
  };
  access.clear(); tourAccess.clear();
  for (const r of tours.data ?? []) tourAccess.set(r.id, "owner");
  for (const r of own.data ?? []) {
    const s = r.state as { match: Match; teams: Team[] };
    data.matches.push(s.match);
    access.set(r.id, { owner: true, role: null, slug: r.slug });
  }
  const memberIds = (members.data ?? []).map((m) => m.match_id)
    .filter((id) => !data.matches.some((m) => m.id === id));
  if (memberIds.length) {
    const rows = await sb.from("wl_matches").select("id,state,slug").in("id", memberIds);
    if (rows.error) throw rows.error;
    for (const r of rows.data ?? []) {
      const s = r.state as { match: Match; teams: Team[] };
      data.matches.push(s.match);
      for (const t of s.teams ?? [])
        if (!data.teams.some((x) => x.id === t.id)) data.teams.push(t);
      const role = (members.data ?? []).find((m) => m.match_id === r.id)?.role as "scorer" | "viewer";
      access.set(r.id, { owner: false, role, slug: r.slug });
    }
  }
  // Tournaments joined by room code (logged-in member rows). Guest joins
  // stay device-only. Pre-patch DBs have no members table — ignore that.
  try {
    const joined = await sb.from("wl_tournament_members")
      .select("tournament_id,role").eq("user_id", userId);
    if (!joined.error) {
      for (const row of joined.data ?? []) {
        if (data.tournaments.some((t) => t.id === row.tournament_id)) continue;
        const pub = await fetchTournamentPublic(row.tournament_id);
        if (!pub) continue;
        data.tournaments.push(pub.tournament);
        tourAccess.set(row.tournament_id, row.role as "viewer" | "scorer");
        for (const t of pub.teams)
          if (!data.teams.some((x) => x.id === t.id)) data.teams.push(t);
        for (const m of pub.matches) {
          if (!data.matches.some((x) => x.id === m.id)) data.matches.push(m);
          if (!access.has(m.id)) access.set(m.id, { owner: false, role: "viewer", slug: slugFor(m.id) });
        }
      }
    }
  } catch { /* join-code patch not applied yet */ }
  return data;
}

let lastSaved = "";
export async function cloudSave(userId: string, data: AppData): Promise<void> {
  const sb = supabase(); if (!sb) return;
  const key = JSON.stringify(data);
  if (key === lastSaved) return;
  const now = new Date().toISOString();
  const teamRows = data.teams
    .filter((t) => !data.matches.some((m) => access.get(m.id)?.owner === false &&
      (m.teamAId === t.id || m.teamBId === t.id) && !data.tournaments.length))
    .map((t) => ({ id: t.id, owner_id: userId, state: t, updated_at: now }));
  // Only upsert teams that belong to own matches/tournaments or standalone:
  // member-match snapshot teams are skipped via access check below.
  const memberTeamIds = new Set<string>();
  for (const m of data.matches) if (access.get(m.id)?.owner === false) {
    memberTeamIds.add(m.teamAId); memberTeamIds.add(m.teamBId);
  }
  for (const t of data.tournaments)
    if (tourAccess.get(t.id) && tourAccess.get(t.id) !== "owner")
      t.teamIds.forEach((id) => memberTeamIds.add(id));
  const ownTeams = teamRows.filter((t) => !memberTeamIds.has(t.id) ||
    data.matches.some((m) => access.get(m.id)?.owner && (m.teamAId === t.id || m.teamBId === t.id)));
  if (ownTeams.length) {
    const r = await sb.from("wl_teams").upsert(ownTeams);
    if (r.error) throw r.error;
  }
  const ownTournaments = data.tournaments.filter(
    (t) => !tourAccess.get(t.id) || tourAccess.get(t.id) === "owner");
  if (ownTournaments.length) {
    // join_code column intentionally omitted: DB generates/keeps it, an
    // upsert must never wipe an existing room code.
    const r = await sb.from("wl_tournaments").upsert(ownTournaments.map((t) => ({
      id: t.id, owner_id: userId, slug: slugFor(t.id), is_public: true, state: t, updated_at: now,
    })));
    if (r.error) throw r.error;
    ownTournaments.forEach((t) => tourAccess.set(t.id, "owner"));
  }
  for (const m of data.matches) {
    const a = access.get(m.id);
    const teams = data.teams.filter((t) => t.id === m.teamAId || t.id === m.teamBId);
    const inJoinedRoom = !!m.tournamentId && !!tourAccess.get(m.tournamentId)
      && tourAccess.get(m.tournamentId) !== "owner";
    if (inJoinedRoom && !a) {
      access.set(m.id, { owner: false, role: "viewer", slug: slugFor(m.id) });
    } else if (!a || a.owner) {
      const slug = a?.slug ?? slugFor(m.id);
      const r = await sb.from("wl_matches").upsert({
        id: m.id, owner_id: userId, tournament_id: m.tournamentId ?? null,
        slug, is_public: true, state: { match: m, teams }, updated_at: now,
      });
      if (r.error) throw r.error;
      access.set(m.id, { owner: true, role: null, slug });
    } else if (a.role === "scorer") {
      const r = await sb.from("wl_matches")
        .update({ state: { match: m, teams }, updated_at: now }).eq("id", m.id);
      if (r.error) throw r.error;
    }
  }
  // Delete own rows removed locally.
  const [tIds, tourIds, mIds] = await Promise.all([
    sb.from("wl_teams").select("id").eq("owner_id", userId),
    sb.from("wl_tournaments").select("id").eq("owner_id", userId),
    sb.from("wl_matches").select("id").eq("owner_id", userId),
  ]);
  const del = async (table: string, rows: { id: string }[] | null, keep: Set<string>) => {
    const gone = (rows ?? []).map((r) => r.id).filter((id) => !keep.has(id));
    if (gone.length) await sb.from(table).delete().in("id", gone);
  };
  await del("wl_matches", mIds.data, new Set(data.matches.map((m) => m.id)));
  await del("wl_tournaments", tourIds.data, new Set(data.tournaments.map((t) => t.id)));
  await del("wl_teams", tIds.data, new Set(ownTeams.map((t) => t.id)));
  lastSaved = key;
}

export async function claimScorer(matchId: string, name: string):
  Promise<{ claimed: boolean; holder: string }> {
  const sb = supabase(); if (!sb) return { claimed: true, holder: name };
  const { data, error } = await sb.rpc("wl_claim_scorer", { p_match: matchId, p_name: name });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { claimed: !!row?.claimed, holder: row?.holder ?? "Another scorer" };
}
export async function releaseScorer(matchId: string) {
  const sb = supabase(); if (!sb) return;
  await sb.rpc("wl_release_scorer", { p_match: matchId });
}

export async function createInvite(matchId: string, role: "scorer" | "viewer", userId: string) {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const code = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6);
  const { error } = await sb.from("wl_match_invites")
    .insert({ code, match_id: matchId, role, created_by: userId });
  if (error) throw error;
  return code;
}
export async function redeemInvite(code: string) {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const { data, error } = await sb.rpc("wl_redeem_invite", { p_code: code });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { matchId: row.match_id as string, role: row.role as string } : null;
}

export interface PublicMatch { match: Match; teams: Team[]; scorerName: string | null }
export async function fetchPublicMatch(slug: string): Promise<PublicMatch | null> {
  const sb = supabase(); if (!sb) return null;
  const { data, error } = await sb.from("wl_matches")
    .select("state,scorer_name").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const s = data.state as { match: Match; teams: Team[] };
  return { match: s.match, teams: s.teams ?? [], scorerName: data.scorer_name };
}
/** Realtime updates with polling fallback; returns unsubscribe. */
export function subscribePublicMatch(slug: string, onChange: () => void) {
  const sb = supabase(); if (!sb) return () => {};
  const channel = sb.channel(`live-${slug}`)
    .on("postgres_changes",
      { event: "UPDATE", schema: "public", table: "wl_matches", filter: `slug=eq.${slug}` },
      () => onChange())
    .subscribe();
  const poll = setInterval(onChange, 15000); // safety net if realtime drops
  return () => { clearInterval(poll); void sb.removeChannel(channel); };
}

/* ---- Tournament room join codes (eFootball style, guest join) ---- */
export interface TournamentMember { displayName: string; role: string; createdAt: string }
export interface PublicTournament {
  tournament: Tournament; teams: Team[]; matches: Match[]; members: TournamentMember[];
}
type PayloadRow = {
  tournament: Tournament; teams: Team[]; matches: Match[];
  members: { display_name: string; role: string; created_at: string }[];
};
const toPublic = (row: PayloadRow | undefined): PublicTournament | null => row ? {
  tournament: row.tournament, teams: row.teams ?? [], matches: row.matches ?? [],
  members: (row.members ?? []).map((m) => ({
    displayName: m.display_name, role: m.role, createdAt: m.created_at })),
} : null;

/** Owner only: get or create the big WL-XXXXXX room code. */
export async function ensureTournamentCode(tournamentId: string): Promise<string> {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const { data, error } = await sb.rpc("wl_ensure_tournament_code", { p_tournament: tournamentId });
  if (error) throw error;
  return data as string;
}
/** View a tournament room by code — no login needed. Null = wrong code. */
export async function findTournamentByCode(code: string): Promise<PublicTournament | null> {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const { data, error } = await sb.rpc("wl_find_tournament_by_code", { p_code: code });
  if (error) throw error;
  return toPublic(Array.isArray(data) ? data[0] : data);
}
export async function fetchTournamentPublic(id: string): Promise<PublicTournament | null> {
  const sb = supabase(); if (!sb) return null;
  const { data, error } = await sb.rpc("wl_tournament_public", { p_tournament: id });
  if (error) throw error;
  return toPublic(Array.isArray(data) ? data[0] : data);
}
/** Join the room with code + name. Works as guest (no account). */
export async function joinTournament(code: string, name: string, device: string) {
  const sb = supabase(); if (!sb) throw new Error("Cloud not configured");
  const { data, error } = await sb.rpc("wl_join_tournament",
    { p_code: code, p_name: name, p_device: device });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { tournamentId: row.tournament_id as string,
    role: row.role as string, displayName: row.display_name as string } : null;
}
export async function listTournamentMembers(tournamentId: string): Promise<TournamentMember[]> {
  const sb = supabase(); if (!sb) return [];
  const { data, error } = await sb.from("wl_tournament_members")
    .select("display_name,role,created_at").eq("tournament_id", tournamentId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((m) => ({
    displayName: m.display_name as string, role: m.role as string,
    createdAt: m.created_at as string }));
}
