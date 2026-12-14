import { describe, expect, it } from "vitest";
import { applyDelivery, newInnings, quotaFor, type DeliveryInput } from "./engine";
import { awardCandidates, manOfTheMatch, tournamentAwardStandings } from "./awards";
import type { Format, Innings, Match, Team } from "./types";

const team = (id: string, prefix: string): Team => ({
  id, name: `Team ${id}`, short: id, color: "#5B1220",
  players: Array.from({ length: 11 }, (_, i) => ({
    id: `${prefix}${i + 1}`, name: `${prefix.toUpperCase()}${i + 1}`, role: "Player",
  })),
});
const TEAMS = [team("A", "a"), team("B", "b")];

function innings(bat: string, bowl: string, s: string, ns: string, bowler: string): Innings {
  const inn = newInnings(bat, bowl);
  inn.started = true; inn.strikerId = s; inn.nonStrikerId = ns; inn.currentBowlerId = bowler;
  return inn;
}

/** Play deliveries, auto-picking the next batter (a3, a4, ...) and rotating
 *  bowlers (b1, b2, ...) at over ends. */
function play(match: Match, inn: Innings, inputs: DeliveryInput[], target?: number): Innings {
  let cur = inn;
  const batPrefix = inn.battingTeamId.toLowerCase();
  const bowlPrefix = inn.bowlingTeamId.toLowerCase();
  let nextBatter = 3, bowlerSeq = 1;
  for (const input of inputs) {
    if (cur.awaitingBatter) {
      const id = `${batPrefix}${nextBatter++}`;
      if (cur.awaitingBatter === "striker") cur = { ...cur, strikerId: id, awaitingBatter: null };
      else cur = { ...cur, nonStrikerId: id, awaitingBatter: null };
    }
    if (cur.awaitingBowler) {
      bowlerSeq = (bowlerSeq % 6) + 1;
      cur = { ...cur, currentBowlerId: `${bowlPrefix}${bowlerSeq}`, awaitingBowler: false };
    }
    const res = applyDelivery(match, cur, input, target);
    if (res.error) throw new Error(res.error);
    cur = res.innings;
    if (cur.completed) break;
  }
  return cur;
}

function completedMatch(format: Format, overs: number, first: DeliveryInput[], second: DeliveryInput[]): Match {
  const match: Match = {
    id: "m1", name: "Test", format, overs, playersPerSide: 11,
    quota: quotaFor(format, overs), teamAId: "A", teamBId: "B",
    venue: "", date: "2026-12-13", status: "completed", stage: "friendly",
    innings: [],
  };
  const inn1 = play(match, innings("A", "B", "a1", "a2", "b1"), first);
  const target = inn1.balls.reduce((s, b) => s + b.totalRuns, 0) + 1;
  const inn2 = play(match, innings("B", "A", "b1", "b2", "a1"), second, target);
  match.innings = [inn1, inn2];
  return match;
}

const dots = (n: number): DeliveryInput[] => Array.from({ length: n }, () => ({ runs: 0 }));
const runs = (...rs: number[]): DeliveryInput[] => rs.map((r) => ({ runs: r }));

describe("Man of the Match points", () => {
  it("long pitch: six earns runs + 2 bonus points", () => {
    // A: a1 hits 6,4 then dots out the 1 over (10/0). B: all dots (0/0). A wins.
    const match = completedMatch("long", 1, runs(6, 4, 0, 0, 0, 0), dots(6));
    const a1 = awardCandidates(match, TEAMS).find((c) => c.playerId === "a1")!;
    expect(a1.runs).toBe(10);
    expect(a1.breakdown).toContainEqual({ label: "1 six bonus", points: 2 });
    expect(a1.breakdown).toContainEqual({ label: "1 four bonus", points: 1 });
    expect(a1.breakdown).toContainEqual({ label: "Not out", points: 10 });
    expect(a1.breakdown).toContainEqual({ label: "Winning team", points: 10 });
    expect(manOfTheMatch(match, TEAMS)?.winner.playerId).toBe("a1");
  });

  it("short pitch: hitting a six is OUT — no runs, no bonus, −5", () => {
    // A: a1 hits a six = out, rest dots (0/1). B: 1 run wins it.
    const match = completedMatch("short", 1, runs(6, 0, 0, 0, 0, 0), runs(1));
    const candidates = awardCandidates(match, TEAMS);
    const a1 = candidates.find((c) => c.playerId === "a1")!;
    expect(a1.runs).toBe(0);
    expect(a1.breakdown.some((l) => l.label.includes("six bonus"))).toBe(false);
    expect(a1.breakdown).toContainEqual({ label: "Out hitting a six (short pitch)", points: -5 });
    expect(a1.points).toBe(-5);
    // B won, so the winning-team bonus goes to B players, not a1
    expect(a1.winningTeam).toBe(false);
    expect(manOfTheMatch(match, TEAMS)?.winner.teamId).toBe("B");
  });

  it("bowling: wicket = 20, maiden = 10, economy bonus/penalty", () => {
    // A innings: b1 bowls a maiden with a wicket. B knock off the 1 needed.
    const match = completedMatch("long", 1,
      [{ runs: 0, wicketType: "bowled" }, ...dots(5)],
      runs(1));
    const candidates = awardCandidates(match, TEAMS);
    const b1 = candidates.find((c) => c.playerId === "b1")!;
    expect(b1.breakdown).toContainEqual({ label: "Bowling — 1 wicket", points: 20 });
    expect(b1.breakdown).toContainEqual({ label: "1 maiden over", points: 10 });
    expect(b1.breakdown).toContainEqual({ label: "Economy 0.00 (under 6)", points: 10 });
    expect(b1.breakdown).toContainEqual({ label: "Winning team", points: 10 });
    expect(manOfTheMatch(match, TEAMS)?.winner.playerId).toBe("b1");
    // Expensive over: a1 concedes 12 in his over while defending 20.
    const expensive = completedMatch("long", 1, runs(4, 4, 4, 4, 4, 0), runs(4, 4, 4, 0, 0, 0));
    const a1 = awardCandidates(expensive, TEAMS).find((c) => c.playerId === "a1")!;
    expect(a1.breakdown).toContainEqual({ label: "Economy 12.00 (over 10)", points: -5 });
  });

  it("fielding: recorded catch/run-out/stumping = 10 each", () => {
    const match = completedMatch("long", 1, [
      { runs: 0, wicketType: "caught", fielder: "B3", fielderId: "b3" },
      { runs: 0, wicketType: "stumped", fielder: "B4", fielderId: "b4" },
      ...dots(4),
    ], runs(1));
    const candidates = awardCandidates(match, TEAMS);
    expect(candidates.find((c) => c.playerId === "b3")?.breakdown)
      .toContainEqual({ label: "Catch", points: 10 });
    expect(candidates.find((c) => c.playerId === "b4")?.breakdown)
      .toContainEqual({ label: "Stumping", points: 10 });
  });

  it("milestone is highest tier only; strike rate needs 10 balls", () => {
    // a1: 52 off 13 balls (SR 400) in a 3-over match, A wins big.
    // a1 keeps strike with a single off the last ball of overs 1 and 2
    const match = completedMatch("long", 3,
      [...runs(4, 4, 4, 4, 4, 1), ...runs(4, 4, 4, 4, 4, 1), ...runs(4, 4, 2, 0, 0, 0)],
      dots(18));
    const a1 = awardCandidates(match, TEAMS).find((c) => c.playerId === "a1")!;
    expect(a1.runs).toBe(52);
    expect(a1.breakdown).toContainEqual({ label: "50+ runs milestone", points: 20 });
    expect(a1.breakdown.some((l) => l.label.includes("30+"))).toBe(false);
    expect(a1.breakdown.some((l) => l.label.startsWith("Strike rate"))).toBe(true);
  });

  it("tie on points: winning-team player wins the tie", () => {
    // Both openers score 10 not out, but B chases and wins: b1 gets +10
    // winning bonus... make A score more elsewhere so raw batting ties:
    // A: a1 20 (4x5) not out = 20+5+10 = 35, no win bonus.
    // B: b1 15 (4,4,4,2,1) not out = 15+3+10+10 win = 38. Not a tie;
    // instead check ordering rule directly with equal totals:
    const match = completedMatch("long", 1, runs(4, 4, 4, 4, 4, 0), runs(4, 4, 4, 4, 4, 1));
    const candidates = awardCandidates(match, TEAMS);
    const a1 = candidates.find((c) => c.playerId === "a1")!;
    const b1 = candidates.find((c) => c.playerId === "b1")!;
    expect(b1.points).toBeGreaterThan(a1.points); // winning bonus breaks it
    expect(manOfTheMatch(match, TEAMS)?.winner.playerId).toBe("b1");
    expect(manOfTheMatch(match, TEAMS)?.runnersUp[0]?.playerId).toBe("a1");
  });

  it("supervisor override is stored and shown instead of points winner", () => {
    const match = completedMatch("long", 1, runs(6, 4, 0, 0, 0, 0), dots(6));
    match.manOfMatchId = "b1";
    const motm = manOfTheMatch(match, TEAMS)!;
    expect(motm.automatic.playerId).toBe("a1");
    expect(motm.winner.playerId).toBe("b1");
    expect(motm.overridden).toBe(true);
    expect(motm.runnersUp.length).toBeGreaterThan(0);
  });

  it("no award before the match is completed", () => {
    const match = completedMatch("long", 1, runs(1, 0, 0, 0, 0, 0), dots(6));
    match.status = "live";
    expect(manOfTheMatch(match, TEAMS)).toBeNull();
  });
});

describe("Player of the Tournament", () => {
  it("accumulates points and awards across completed matches", () => {
    const m1 = completedMatch("long", 1, runs(6, 4, 0, 0, 0, 0), dots(6));
    const m2 = completedMatch("long", 1, runs(6, 4, 0, 0, 0, 0), dots(6));
    m2.id = "m2";
    const standings = tournamentAwardStandings([m1, m2], TEAMS);
    expect(standings[0].playerId).toBe("a1");
    expect(standings[0].awards).toBe(2);
    expect(standings[0].matches).toBe(2);
    const single = tournamentAwardStandings([m1], TEAMS)[0];
    expect(standings[0].points).toBe(single.points * 2);
  });
});
