import { matchResult, summarise } from "./engine";
import type { Match, Team } from "./types";

/* ---------------- Man of the Match / Player of the Tournament ----------------
 *
 * Points formula (shown to users under "How is this decided?"):
 *   Batting   1 pt per run · four +1 · six +2 (LONG pitch only — on short
 *             pitch a six is OUT: no runs, no bonus, and −5 pts for the
 *             dismissal) · 30+ runs +10 · 50+ runs +20 (highest tier only,
 *             not cumulative) · not out +10 · strike rate over 150 +10,
 *             under 100 −5 (only after facing at least 10 balls).
 *   Bowling   wicket 20 pts · maiden over 10 · economy under 6 +10,
 *             over 10 −5 (only after bowling at least 1 over).
 *   Fielding  catch / run out / stumping 10 pts each (when the fielder
 *             was recorded in the wicket flow).
 *   Winning team player +10.
 * Ties: winning-team player first, then higher batting+bowling points,
 * then more wickets, then more runs, then name A–Z.
 * The supervisor can override the automatic winner; the override is stored
 * on the match (match.manOfMatchId) and shown instead.
 */

export interface PointsLine { label: string; points: number }

export interface AwardCandidate {
  playerId: string; name: string; teamId: string; teamName: string;
  points: number;
  battingPoints: number; bowlingPoints: number; fieldingPoints: number;
  runs: number; balls: number; fours: number; sixes: number; notOut: boolean;
  wickets: number; runsConceded: number; oversText: string; maidens: number;
  catches: number; runOuts: number; stumpings: number;
  winningTeam: boolean;
  breakdown: PointsLine[];
  figures: string;
}

export interface ManOfMatch {
  /** the declared winner — the supervisor override if set, else top points */
  winner: AwardCandidate;
  /** true when the winner was chosen by the supervisor, not by points */
  overridden: boolean;
  /** highest points scorer (the automatic winner) */
  automatic: AwardCandidate;
  /** next best by points after the declared winner */
  runnersUp: AwardCandidate[];
  /** every player who scored points, best first */
  candidates: AwardCandidate[];
}

const MIN_BALLS_FOR_SR = 10;
const MIN_LEGAL_BALLS_FOR_ECONOMY = 6;

function blankCandidate(
  playerId: string, name: string, teamId: string, teamName: string
): AwardCandidate {
  return {
    playerId, name, teamId, teamName, points: 0,
    battingPoints: 0, bowlingPoints: 0, fieldingPoints: 0,
    runs: 0, balls: 0, fours: 0, sixes: 0, notOut: false,
    wickets: 0, runsConceded: 0, oversText: "0.0", maidens: 0,
    catches: 0, runOuts: 0, stumpings: 0,
    winningTeam: false, breakdown: [], figures: "",
  };
}

/** Points for every player who batted, bowled or fielded a dismissal. */
export function awardCandidates(match: Match, teams: Team[]): AwardCandidate[] {
  const teamOf = (id: string) => teams.find((t) => t.id === id);
  const winnerId = match.winnerId ?? matchResult(match, teams).winnerId;
  const byId = new Map<string, AwardCandidate>();
  const ensure = (teamId: string, playerId: string) => {
    let c = byId.get(playerId);
    if (!c) {
      const team = teamOf(teamId);
      c = blankCandidate(
        playerId,
        team?.players.find((p) => p.id === playerId)?.name ?? "Unknown player",
        teamId, team?.name ?? "Unknown team"
      );
      c.winningTeam = !!winnerId && teamId === winnerId;
      byId.set(playerId, c);
    }
    return c;
  };
  const add = (c: AwardCandidate, label: string, points: number,
    bucket: "battingPoints" | "bowlingPoints" | "fieldingPoints" | "points") => {
    if (points === 0) return;
    c.breakdown.push({ label, points });
    c.points += points;
    if (bucket !== "points") c[bucket] += points;
  };

  for (const inn of match.innings) {
    if (!inn.started) continue;
    const summary = summarise(inn, teamOf(inn.battingTeamId), teamOf(inn.bowlingTeamId));

    for (const b of summary.batting) {
      if (b.balls === 0 && !b.out) continue; // did not really bat
      const c = ensure(inn.battingTeamId, b.playerId);
      c.runs += b.runs; c.balls += b.balls; c.fours += b.fours; c.sixes += b.sixes;
      if (!b.out && b.balls > 0) c.notOut = true;
      add(c, `Batting — ${b.runs} run${b.runs === 1 ? "" : "s"}`, b.runs, "battingPoints");
      if (b.fours > 0) add(c, `${b.fours} four${b.fours === 1 ? "" : "s"} bonus`, b.fours, "battingPoints");
      // Six bonus is long-pitch only: on short pitch a six is out (see below).
      if (match.format === "long" && b.sixes > 0)
        add(c, `${b.sixes} six${b.sixes === 1 ? "" : "es"} bonus`, b.sixes * 2, "battingPoints");
      if (b.runs >= 50) add(c, "50+ runs milestone", 20, "battingPoints");
      else if (b.runs >= 30) add(c, "30+ runs milestone", 10, "battingPoints");
      if (!b.out && b.balls > 0) add(c, "Not out", 10, "battingPoints");
      if (b.balls >= MIN_BALLS_FOR_SR) {
        const sr = (b.runs / b.balls) * 100;
        if (sr > 150) add(c, `Strike rate ${sr.toFixed(0)} (over 150)`, 10, "battingPoints");
        else if (sr < 100) add(c, `Strike rate ${sr.toFixed(0)} (under 100)`, -5, "battingPoints");
      }
    }

    for (const bw of summary.bowling) {
      const c = ensure(inn.bowlingTeamId, bw.playerId);
      c.wickets += bw.wickets; c.runsConceded += bw.runs; c.maidens += bw.maidens;
      c.oversText = bw.overs;
      if (bw.wickets > 0)
        add(c, `Bowling — ${bw.wickets} wicket${bw.wickets === 1 ? "" : "s"}`, bw.wickets * 20, "bowlingPoints");
      if (bw.maidens > 0)
        add(c, `${bw.maidens} maiden over${bw.maidens === 1 ? "" : "s"}`, bw.maidens * 10, "bowlingPoints");
      if (bw.legalBalls >= MIN_LEGAL_BALLS_FOR_ECONOMY) {
        if (bw.economy < 6) add(c, `Economy ${bw.economy.toFixed(2)} (under 6)`, 10, "bowlingPoints");
        else if (bw.economy > 10) add(c, `Economy ${bw.economy.toFixed(2)} (over 10)`, -5, "bowlingPoints");
      }
    }

    for (const ball of inn.balls) {
      if (!ball.wicket) continue;
      if (ball.wicket.type === "sixout") {
        const c = ensure(inn.battingTeamId, ball.wicket.batterId);
        add(c, "Out hitting a six (short pitch)", -5, "battingPoints");
      }
      const fielderId = ball.wicket.fielderId;
      if (fielderId && (ball.wicket.type === "caught" || ball.wicket.type === "runout" || ball.wicket.type === "stumped")) {
        const c = ensure(inn.bowlingTeamId, fielderId);
        if (ball.wicket.type === "caught") { c.catches++; add(c, "Catch", 10, "fieldingPoints"); }
        if (ball.wicket.type === "runout") { c.runOuts++; add(c, "Run out", 10, "fieldingPoints"); }
        if (ball.wicket.type === "stumped") { c.stumpings++; add(c, "Stumping", 10, "fieldingPoints"); }
      }
    }
  }

  const candidates = [...byId.values()];
  for (const c of candidates) {
    if (c.winningTeam) add(c, "Winning team", 10, "points");
    const parts: string[] = [];
    if (c.balls > 0 || c.runs > 0) parts.push(`${c.runs}${c.notOut ? "*" : ""} (${c.balls} ball${c.balls === 1 ? "" : "s"})`);
    if (c.oversText !== "0.0" || c.wickets > 0) parts.push(`${c.wickets}/${c.runsConceded} in ${c.oversText} overs`);
    const fielding = c.catches + c.runOuts + c.stumpings;
    if (fielding > 0) parts.push(`${fielding} fielding dismissal${fielding === 1 ? "" : "s"}`);
    c.figures = parts.join(" · ") || "—";
  }

  return candidates.sort((x, y) =>
    y.points - x.points ||
    Number(y.winningTeam) - Number(x.winningTeam) ||
    (y.battingPoints + y.bowlingPoints) - (x.battingPoints + x.bowlingPoints) ||
    y.wickets - x.wickets ||
    y.runs - x.runs ||
    x.name.localeCompare(y.name)
  );
}

/** Declared Man of the Match for a completed match, or null if there is
 *  nothing to award yet. A stored supervisor override wins over points. */
export function manOfTheMatch(match: Match, teams: Team[]): ManOfMatch | null {
  if (match.status !== "completed") return null;
  const candidates = awardCandidates(match, teams);
  if (candidates.length === 0) return null;
  const automatic = candidates[0];
  const override = match.manOfMatchId
    ? candidates.find((c) => c.playerId === match.manOfMatchId)
    : undefined;
  // An override for a player with no recorded contribution still shows,
  // with zero points, so the supervisor's choice is never lost.
  const winner = override ?? (match.manOfMatchId ? overrideCandidate(match, teams) : automatic);
  return {
    winner,
    overridden: !!match.manOfMatchId && winner.playerId !== automatic.playerId,
    automatic,
    runnersUp: candidates.filter((c) => c.playerId !== winner.playerId).slice(0, 2),
    candidates,
  };
}

function overrideCandidate(match: Match, teams: Team[]): AwardCandidate {
  for (const team of teams) {
    const player = team.players.find((p) => p.id === match.manOfMatchId);
    if (player) {
      const c = blankCandidate(player.id, player.name, team.id, team.name);
      c.winningTeam = team.id === match.winnerId;
      c.figures = "Chosen by the supervisor";
      return c;
    }
  }
  const c = blankCandidate(match.manOfMatchId!, "Unknown player", "", "");
  c.figures = "Chosen by the supervisor";
  return c;
}

export interface TournamentAwardRow {
  playerId: string; name: string; teamId: string; teamName: string;
  points: number; matches: number; awards: number;
  runs: number; wickets: number;
}

/** Player of the Tournament standings: award points accumulated across
 *  every completed match, plus how many Man of the Match awards each
 *  player has won (automatic or supervisor override). */
export function tournamentAwardStandings(matches: Match[], teams: Team[]): TournamentAwardRow[] {
  const rows = new Map<string, TournamentAwardRow>();
  for (const match of matches) {
    if (match.status !== "completed") continue;
    const motm = manOfTheMatch(match, teams);
    for (const c of awardCandidates(match, teams)) {
      let row = rows.get(c.playerId);
      if (!row) {
        row = {
          playerId: c.playerId, name: c.name, teamId: c.teamId, teamName: c.teamName,
          points: 0, matches: 0, awards: 0, runs: 0, wickets: 0,
        };
        rows.set(c.playerId, row);
      }
      row.points += c.points; row.matches++; row.runs += c.runs; row.wickets += c.wickets;
    }
    if (motm) {
      const row = rows.get(motm.winner.playerId);
      if (row) row.awards++;
      else rows.set(motm.winner.playerId, {
        playerId: motm.winner.playerId, name: motm.winner.name,
        teamId: motm.winner.teamId, teamName: motm.winner.teamName,
        points: 0, matches: 0, awards: 1, runs: 0, wickets: 0,
      });
    }
  }
  return [...rows.values()].sort((x, y) =>
    y.points - x.points || y.awards - x.awards || y.wickets - x.wickets ||
    y.runs - x.runs || x.name.localeCompare(y.name)
  );
}
