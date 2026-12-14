import { knockoutPlan } from "./engine";
import type { Match, Stage, Tournament, TournamentType } from "./types";

export interface TournamentTypeMeta {
  type: TournamentType; label: string; desc: string; minTeams: number;
}

export const TOURNAMENT_TYPES: TournamentTypeMeta[] = [
  { type: "league-knockout", label: "League + Knockout", minTeams: 2,
    desc: "Everyone plays everyone, then semi-finals and a final." },
  { type: "league", label: "League", minTeams: 2,
    desc: "Round robin — top of the points table is champion." },
  { type: "knockout", label: "Knockout", minTeams: 2,
    desc: "Single elimination — lose once and you are out." },
  { type: "playoffs", label: "League + Playoffs (IPL style)", minTeams: 4,
    desc: "Top 4: Qualifier 1, Eliminator, Qualifier 2, Final." },
  { type: "groups-knockout", label: "Groups + Knockout", minTeams: 6,
    desc: "Two groups — top 2 from each group reach the semi-finals." },
  { type: "double-league", label: "Double League", minTeams: 2,
    desc: "Everyone plays everyone twice — table topper is champion." },
];

export const tournamentType = (t: Tournament): TournamentType => t.type ?? "league-knockout";
export const typeLabel = (type: TournamentType) =>
  TOURNAMENT_TYPES.find((x) => x.type === type)?.label ?? type;

export interface FixtureSpec { a: string; b: string; stage: Stage; name?: string }

const roundRobin = (ids: string[], stage: Stage, namePrefix?: string): FixtureSpec[] => {
  const out: FixtureSpec[] = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++)
      out.push({ a: ids[i], b: ids[j], stage, name: namePrefix });
  return out;
};

/** Split into two balanced groups, alternating seeds: 1,3,5.. / 2,4,6.. */
export function splitGroups(teamIds: string[]): string[][] {
  const a: string[] = [], b: string[] = [];
  teamIds.forEach((id, i) => (i % 2 === 0 ? a : b).push(id));
  return [a, b];
}

const stageForRound = (teamsInRound: number): { stage: Stage; label: string } =>
  teamsInRound <= 2 ? { stage: "final", label: "Final" }
  : teamsInRound <= 4 ? { stage: "semi", label: "Semi-final" }
  : teamsInRound <= 8 ? { stage: "quarter", label: "Quarter-final" }
  : { stage: "quarter", label: `Round of ${teamsInRound}` };

function knockoutRound(teamIds: string[]): FixtureSpec[] {
  const { stage, label } = stageForRound(teamIds.length);
  const out: FixtureSpec[] = [];
  for (let i = 0; i + 1 < teamIds.length; i += 2)
    out.push({ a: teamIds[i], b: teamIds[i + 1], stage,
      name: teamIds.length <= 2 ? "Final" : `${label} ${i / 2 + 1}` });
  return out;
}

/** Fixtures created with the tournament. Also returns groups/byes to store. */
export function initialFixtures(type: TournamentType, teamIds: string[]):
  { fixtures: FixtureSpec[]; groups?: string[][]; byes?: string[] } {
  switch (type) {
    case "league":
    case "league-knockout":
    case "playoffs":
      return { fixtures: roundRobin(teamIds, "league") };
    case "double-league":
      return { fixtures: [
        ...roundRobin(teamIds, "league"),
        ...roundRobin([...teamIds].reverse(), "league"),
      ] };
    case "groups-knockout": {
      const groups = splitGroups(teamIds);
      return { groups, fixtures: [
        ...roundRobin(groups[0], "group", "Group A"),
        ...roundRobin(groups[1], "group", "Group B"),
      ] };
    }
    case "knockout": {
      const n = teamIds.length;
      const size = 2 ** Math.ceil(Math.log2(Math.max(2, n)));
      const byeCount = size - n;
      if (byeCount === 0) {
        // Seed pairings: 1 v last, 2 v second-last, ...
        const seeded: string[] = [];
        for (let i = 0; i < n / 2; i++) seeded.push(teamIds[i], teamIds[n - 1 - i]);
        return { fixtures: knockoutRound(seeded), byes: [] };
      }
      const byes = teamIds.slice(0, byeCount);
      const playing = teamIds.slice(byeCount);
      return { byes, fixtures: knockoutRound(playing).map((f) => ({
        ...f, stage: "quarter" as Stage,
        name: (f.name ?? "Match").replace(/^(Semi-final|Quarter-final|Round of \d+)/, "Preliminary"),
      })) };
    }
  }
}

const winner = (m?: Match) => (m?.status === "completed" ? m.winnerId : undefined);
const loser = (m?: Match) => {
  const w = winner(m);
  return w ? (w === m!.teamAId ? m!.teamBId : m!.teamAId) : undefined;
};
const allDone = (ms: Match[]) => ms.length > 0 && ms.every((m) => m.status === "completed" && m.winnerId);

export interface NextStage { label: string; fixtures: FixtureSpec[]; note?: string }

/**
 * The next set of matches to create, or null when nothing is ready
 * (stage in progress, or tournament decided). `ranked` is the points-table
 * order; `groupRanked` the per-group table orders for groups-knockout.
 */
export function nextStage(
  t: Tournament, matches: Match[], ranked: string[], groupRanked: string[][] = [],
): NextStage | null {
  const type = tournamentType(t);
  const byStage = (s: Stage) => matches.filter((m) => m.stage === s);
  const league = [...byStage("league"), ...byStage("group")];
  const final = byStage("final")[0];
  if (final) return null;

  if (type === "league" || type === "double-league") return null;

  if (type === "league-knockout") {
    const semis = byStage("semi");
    if (semis.length === 0) {
      if (league.length === 0) return null;
      const p = knockoutPlan(ranked);
      if (p.directFinal)
        return { label: "Create the final (both teams)",
          fixtures: [{ a: p.directFinal[0], b: p.directFinal[1], stage: "final", name: "Final" }] };
      return { label: p.semis.length === 1
          ? "Create the semi-final (2nd v 3rd)" : "Create semi-finals from the top 4 teams",
        fixtures: p.semis.map(([a, b], i) => ({ a, b, stage: "semi" as Stage,
          name: p.semis.length === 1 ? "Semi-final" : `Semi-final ${i + 1}` })) };
    }
    if (!allDone(semis)) return null;
    const p = knockoutPlan(ranked);
    const finalists = p.byeTeamId ? [p.byeTeamId, winner(semis[0])!] : semis.map((s) => winner(s)!);
    return { label: "Create the final",
      fixtures: [{ a: finalists[0], b: finalists[1], stage: "final", name: "Final" }] };
  }

  if (type === "playoffs") {
    const q1 = byStage("qualifier1")[0], el = byStage("eliminator")[0], q2 = byStage("qualifier2")[0];
    if (!q1 && !el) {
      if (league.length === 0 || ranked.length < 4) return null;
      return { label: "Create Qualifier 1 and the Eliminator", fixtures: [
        { a: ranked[0], b: ranked[1], stage: "qualifier1", name: "Qualifier 1" },
        { a: ranked[2], b: ranked[3], stage: "eliminator", name: "Eliminator" },
      ] };
    }
    if (!q2) {
      if (!winner(q1) || !winner(el)) return null;
      return { label: "Create Qualifier 2", fixtures: [
        { a: loser(q1)!, b: winner(el)!, stage: "qualifier2", name: "Qualifier 2" }] };
    }
    if (!winner(q1) || !winner(q2)) return null;
    return { label: "Create the final", fixtures: [
      { a: winner(q1)!, b: winner(q2)!, stage: "final", name: "Final" }] };
  }

  if (type === "groups-knockout") {
    const semis = byStage("semi");
    if (semis.length === 0) {
      if (league.length === 0 || groupRanked.length < 2
        || groupRanked[0].length < 2 || groupRanked[1].length < 2) return null;
      const [ga, gb] = groupRanked;
      return { label: "Create semi-finals (top 2 from each group)", fixtures: [
        { a: ga[0], b: gb[1], stage: "semi", name: "Semi-final 1" },
        { a: gb[0], b: ga[1], stage: "semi", name: "Semi-final 2" },
      ] };
    }
    if (!allDone(semis)) return null;
    return { label: "Create the final", fixtures: [
      { a: winner(semis[0])!, b: winner(semis[1])!, stage: "final", name: "Final" }] };
  }

  // knockout: advance round by round from the latest completed round
  const koStages: Stage[] = ["quarter", "semi"];
  const rounds = koStages.map(byStage).filter((r) => r.length > 0);
  if (rounds.length === 0) return null;
  const last = rounds[rounds.length - 1];
  if (!allDone(last)) return null;
  const advancing = [...(rounds.length === 1 ? (t.byes ?? []) : []),
    ...last.map((m) => winner(m)!)];
  if (advancing.length < 2) return null;
  const fixtures = knockoutRound(advancing);
  const label = advancing.length <= 2 ? "Create the final"
    : advancing.length <= 4 ? "Create the semi-finals"
    : advancing.length <= 8 ? "Create the quarter-finals" : "Create the next round";
  return { label, fixtures };
}

/** Champion team id once decided: final winner, or league table topper
 *  after every league match is complete. */
export function championId(t: Tournament, matches: Match[], ranked: string[]): string | undefined {
  const type = tournamentType(t);
  const final = matches.find((m) => m.stage === "final");
  if (final) return winner(final);
  if (type === "league" || type === "double-league") {
    const league = matches.filter((m) => m.stage === "league");
    if (league.length > 0 && league.every((m) => m.status === "completed"))
      return ranked[0];
  }
  return undefined;
}
