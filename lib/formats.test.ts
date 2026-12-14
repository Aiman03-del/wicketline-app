import { describe, expect, it } from "vitest";
import { championId, initialFixtures, nextStage, splitGroups } from "./formats";
import type { Match, Tournament, TournamentType } from "./types";

const mkT = (type: TournamentType, n: number, extra: Partial<Tournament> = {}): Tournament => ({
  id: "t1", name: "Cup", format: "short", overs: 8, playersPerSide: 9,
  quota: { normalMax: 2, exceedCount: 1, exceedMax: 3 },
  teamIds: Array.from({ length: n }, (_, i) => `team${i + 1}`),
  venue: "Ground", createdAt: "2026-12-14", type, ...extra,
});
let seq = 0;
const play = (t: Tournament, specs: ReturnType<typeof initialFixtures>["fixtures"],
  winnerOf: (a: string, b: string) => string = (a) => a): Match[] =>
  specs.map((s) => ({
    id: `m${seq++}`, tournamentId: t.id, name: s.name ?? `${s.a} vs ${s.b}`,
    format: t.format, overs: t.overs, playersPerSide: t.playersPerSide, quota: t.quota,
    teamAId: s.a, teamBId: s.b, venue: t.venue, date: "2026-12-14",
    status: "completed" as const, stage: s.stage, innings: [],
    winnerId: winnerOf(s.a, s.b),
  }));

/** Play a whole tournament: first-listed team always wins league games in
 *  seed order via ranked = teamIds; knockout winner = first team. */
function runToChampion(type: TournamentType, n: number) {
  const init = initialFixtures(type, mkT(type, n).teamIds);
  const t = mkT(type, n, { groups: init.groups, byes: init.byes });
  const ranked = t.teamIds;
  const groupRanked = (init.groups ?? []).map((g) => [...g]);
  let matches = play(t, init.fixtures);
  for (let guard = 0; guard < 10; guard++) {
    const champ = championId(t, matches, ranked);
    if (champ) return { champ, matches, t };
    const next = nextStage(t, matches, ranked, groupRanked);
    if (!next) break;
    matches = [...matches, ...play(t, next.fixtures)];
  }
  return { champ: championId(t, matches, ranked), matches, t };
}

describe("tournament formats", () => {
  it("league: round robin, table topper champion, no knockout", () => {
    const { fixtures } = initialFixtures("league", ["a", "b", "c", "d"]);
    expect(fixtures).toHaveLength(6);
    const { champ, matches } = runToChampion("league", 4);
    expect(champ).toBe("team1");
    expect(matches.every((m) => m.stage === "league")).toBe(true);
  });

  it("double league: everyone plays everyone twice", () => {
    const { fixtures } = initialFixtures("double-league", ["a", "b", "c", "d"]);
    expect(fixtures).toHaveLength(12);
    expect(runToChampion("double-league", 4).champ).toBe("team1");
  });

  it("league-knockout: semis 1v4/2v3 then final (existing behaviour)", () => {
    const { champ, matches } = runToChampion("league-knockout", 5);
    expect(matches.filter((m) => m.stage === "semi")).toHaveLength(2);
    expect(matches.filter((m) => m.stage === "final")).toHaveLength(1);
    expect(champ).toBe("team1");
  });

  it("league-knockout 2 and 3 teams still work", () => {
    expect(runToChampion("league-knockout", 2).champ).toBe("team1");
    expect(runToChampion("league-knockout", 3).champ).toBe("team1");
  });

  it("knockout 8: quarters, semis, final — lose once and out", () => {
    const { champ, matches } = runToChampion("knockout", 8);
    expect(matches.filter((m) => m.stage === "quarter")).toHaveLength(4);
    expect(matches.filter((m) => m.stage === "semi")).toHaveLength(2);
    expect(matches.filter((m) => m.stage === "final")).toHaveLength(1);
    expect(champ).toBe("team1");
  });

  it("knockout 6: top 2 seeds get byes, preliminary round first", () => {
    const init = initialFixtures("knockout", ["a", "b", "c", "d", "e", "f"]);
    expect(init.byes).toEqual(["a", "b"]);
    expect(init.fixtures).toHaveLength(2);
    const { champ, matches } = runToChampion("knockout", 6);
    expect(matches.filter((m) => m.stage === "semi")).toHaveLength(2);
    expect(champ).toBe("team1");
  });

  it("knockout 4 and 2", () => {
    expect(runToChampion("knockout", 4).champ).toBe("team1");
    const two = runToChampion("knockout", 2);
    expect(two.matches).toHaveLength(1);
    expect(two.matches[0].stage).toBe("final");
  });

  it("playoffs IPL: Q1, Eliminator, Q2, Final", () => {
    const { champ, matches } = runToChampion("playoffs", 6);
    const stages = matches.map((m) => m.stage);
    expect(stages).toContain("qualifier1");
    expect(stages).toContain("eliminator");
    expect(stages).toContain("qualifier2");
    expect(stages.filter((s) => s === "final")).toHaveLength(1);
    // Q1 winner (team1) goes straight to final and wins it
    expect(champ).toBe("team1");
    // Q2 = Q1 loser (team2) vs Eliminator winner (team3)
    const q2 = matches.find((m) => m.stage === "qualifier2")!;
    expect([q2.teamAId, q2.teamBId]).toEqual(["team2", "team3"]);
  });

  it("playoffs: Q1 loser can still become champion via Q2", () => {
    const t = mkT("playoffs", 4);
    let matches = play(t, initialFixtures("playoffs", t.teamIds).fixtures);
    const ranked = t.teamIds;
    let next = nextStage(t, matches, ranked)!;
    // team2 wins Q1, team3 wins Eliminator
    matches = [...matches, ...play(t, next.fixtures, (a, b) => (a === "team1" ? b : a))];
    next = nextStage(t, matches, ranked)!;
    expect(next.fixtures[0].stage).toBe("qualifier2");
    matches = [...matches, ...play(t, next.fixtures)]; // team1 wins Q2
    next = nextStage(t, matches, ranked)!;
    expect(next.fixtures[0]).toMatchObject({ stage: "final", a: "team2", b: "team1" });
    matches = [...matches, ...play(t, next.fixtures, (_a, b) => b)];
    expect(championId(t, matches, ranked)).toBe("team1");
  });

  it("groups-knockout: two groups, A1 v B2 / B1 v A2 semis", () => {
    expect(splitGroups(["a", "b", "c", "d", "e", "f"])).toEqual([["a", "c", "e"], ["b", "d", "f"]]);
    const { champ, matches } = runToChampion("groups-knockout", 8);
    expect(matches.filter((m) => m.stage === "group")).toHaveLength(12);
    const semis = matches.filter((m) => m.stage === "semi");
    expect(semis).toHaveLength(2);
    expect([semis[0].teamAId, semis[0].teamBId]).toEqual(["team1", "team4"]);
    expect([semis[1].teamAId, semis[1].teamBId]).toEqual(["team2", "team3"]);
    expect(champ).toBe("team1");
  });

  it("next stage waits until current stage is finished", () => {
    const t = mkT("playoffs", 4);
    const league = play(t, initialFixtures("playoffs", t.teamIds).fixtures);
    const next = nextStage(t, league, t.teamIds)!;
    const pending = next.fixtures.map((s, i) => ({
      ...play(t, [s])[0], id: `p${i}`, status: "upcoming" as const, winnerId: undefined,
    }));
    expect(nextStage(t, [...league, ...pending], t.teamIds)).toBeNull();
  });

  it("old tournaments without type behave as league-knockout", () => {
    const t = mkT("league-knockout", 4); delete t.type;
    const matches = play(t, initialFixtures("league-knockout", t.teamIds).fixtures);
    expect(nextStage(t, matches, t.teamIds)?.fixtures).toHaveLength(2);
  });
});
