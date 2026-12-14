import type { Ball, ExtraType, Format, Innings, Match, Quota, Team, WicketType } from "./types";
import { uid } from "./types";

/* ---------------- Overs limits ---------------- */

/** Maximum match length by format: short pitch 20 overs, long pitch 50. */
export const MAX_OVERS: Record<Format, number> = { short: 20, long: 50 };

export const formatLabel = (format: Format) => (format === "short" ? "Short pitch" : "Long pitch");

/** "1 over" / "2 overs" — correct singular/plural everywhere. */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Preset match lengths offered for a format — never above its cap. */
export function overPresets(format: Format): number[] {
  return [5, 8, 10, 12, 15, 20, 50].filter((o) => o <= MAX_OVERS[format]);
}

/** Clamp an overs selection into a format's allowed range (1..cap).
 *  Used when switching format with a longer match selected. */
export function clampOvers(format: Format, overs: number): number {
  return Math.max(1, Math.min(MAX_OVERS[format], Math.round(overs) || 1));
}

export type CustomOversParse =
  | { status: "empty" }
  | { status: "ok"; overs: number }
  | { status: "error"; error: string };

/** Parse the custom-overs text field. The field starts empty; typing "7"
 *  means exactly 7. Empty = no custom selection. */
export function parseCustomOvers(format: Format, raw: string): CustomOversParse {
  const text = raw.trim();
  if (text === "") return { status: "empty" };
  if (!/^\d+$/.test(text)) return { status: "error", error: "Enter overs as a number." };
  const overs = Number(text);
  if (overs < 1) return { status: "error", error: "Minimum 1 over." };
  if (overs > MAX_OVERS[format])
    return { status: "error", error: `${formatLabel(format)}: maximum ${MAX_OVERS[format]} overs` };
  return { status: "ok", overs };
}

/* ---------------- Quota ---------------- */

/** Long pitch: international pattern — a bowler may bowl at most ceil(overs/5).
 *  5→1, 8→2, 10→2, 12→3, 15→3, 20→4, 50→10. Short pitch: admin-customised. */
export function quotaFor(format: Format, overs: number, custom?: Quota): Quota {
  if (format === "long") {
    const max = Math.max(1, Math.ceil(overs / 5));
    return { normalMax: max, exceedCount: 0, exceedMax: max };
  }
  return custom ?? { normalMax: 2, exceedCount: 1, exceedMax: 3 };
}

/** Recommended short-pitch quota for a given match length, matching local
 *  patterns: 8ov one bowler 3/rest 2, 10ov two 3s, 12ov one 4/rest 3. */
export function suggestedShortQuota(overs: number): Quota {
  if (overs <= 2) return { normalMax: 1, exceedCount: 0, exceedMax: 1 };
  if (overs <= 6) return { normalMax: 1, exceedCount: 1, exceedMax: 2 };
  if (overs <= 8) return { normalMax: 2, exceedCount: 1, exceedMax: 3 };
  if (overs <= 10) return { normalMax: 2, exceedCount: 2, exceedMax: 3 };
  if (overs <= 12) return { normalMax: 3, exceedCount: 1, exceedMax: 4 };
  const base = Math.floor(overs / 4);
  return { normalMax: base, exceedCount: 1, exceedMax: base + 1 };
}

/** Map a bowling pattern like [3,2,2,1] to the quota model that enforces it. */
export function quotaFromPattern(pattern: number[]): Quota {
  const sorted = [...pattern].sort((a, b) => b - a);
  const max = sorted[0] ?? 1;
  const second = sorted.find((n) => n < max);
  if (second === undefined) return { normalMax: max, exceedCount: 0, exceedMax: max };
  return {
    normalMax: second,
    exceedCount: sorted.filter((n) => n === max).length,
    exceedMax: max,
  };
}

/** The over distribution a quota produces, e.g. 8 overs at 2/1/3 -> [3,2,2,1]. */
export function patternFromQuota(overs: number, q: Quota): number[] {
  const pattern: number[] = [];
  let left = overs;
  for (let i = 0; i < q.exceedCount && left > 0; i++) {
    const take = Math.min(q.exceedMax, left);
    pattern.push(take); left -= take;
  }
  while (left > 0) {
    const take = Math.min(q.normalMax, left);
    pattern.push(take); left -= take;
  }
  return pattern.sort((a, b) => b - a);
}

export interface PatternOption {
  pattern: number[]; quota: Quota; label: string; description: string;
  recommended?: boolean;
}

function patternDescription(q: Quota): string {
  if (q.exceedCount === 0) return `Every bowler up to ${plural(q.normalMax, "over")}`;
  const who = q.exceedCount === 1 ? "One bowler" : `${q.exceedCount} bowlers`;
  return `${who} up to ${plural(q.exceedMax, "over")}, everyone else up to ${q.normalMax}`;
}

/** Validate an advanced/custom quota. Returns a plain-English error or null.
 *  Caps are maximums, but they must be able to cover the match: no cap may
 *  exceed the match length, no bowler can bowl more than half the overs
 *  rounded up (no two overs in a row), and the whole squad's maximums
 *  together must reach the total overs. */
export function validateQuota(overs: number, q: Quota, playersPerSide = 11): string | null {
  if (!Number.isInteger(q.normalMax) || q.normalMax < 1)
    return "Normal max must be at least 1 over.";
  if (q.normalMax > overs)
    return `Normal max cannot be more than the match length (${plural(overs, "over")}).`;
  if (!Number.isInteger(q.exceedCount) || q.exceedCount < 0)
    return "Bowlers allowed to exceed cannot be negative.";
  if (q.exceedCount > playersPerSide)
    return `Only ${playersPerSide} players a side — at most ${playersPerSide} bowlers can exceed the normal max.`;
  if (q.exceedCount > 0) {
    if (q.exceedMax <= q.normalMax)
      return "The exceed limit must be more than the normal max, or set bowlers allowed to exceed to 0.";
    if (q.exceedMax > overs)
      return `The exceed limit cannot be more than the match length (${plural(overs, "over")}).`;
  }
  const mostOneBowler = Math.ceil(overs / 2);
  const hardMax = q.exceedCount > 0 ? q.exceedMax : q.normalMax;
  if (hardMax > mostOneBowler)
    return `No bowler can bowl ${plural(hardMax, "over")} in a ${overs}-over match — with no two overs in a row the most one bowler can bowl is ${mostOneBowler}.`;
  const capacity = q.exceedCount * q.exceedMax +
    Math.max(0, playersPerSide - q.exceedCount) * q.normalMax;
  if (capacity < overs)
    return `These maximums only cover ${plural(capacity, "over")} with ${playersPerSide} players — increase a maximum so ${plural(overs, "over")} can be bowled.`;
  return null;
}

/** Ready-made bowling patterns for a short-pitch match of `overs` overs.
 *  First option is the recommended local pattern. */
export function patternOptions(overs: number): PatternOption[] {
  const recQuota = suggestedShortQuota(overs);
  const rec = patternFromQuota(overs, recQuota);
  const options: PatternOption[] = [{
    pattern: rec, quota: recQuota, label: "Recommended",
    description: patternDescription(recQuota), recommended: true,
  }];
  const seen = new Set([rec.join("-")]);
  const quotaKey = (q: Quota) => `${q.normalMax}/${q.exceedCount}/${q.exceedMax}`;
  const seenQuotas = new Set([quotaKey(recQuota)]);
  const add = (pattern: number[], label: string) => {
    const key = pattern.join("-");
    if (seen.has(key) || pattern.reduce((a, b) => a + b, 0) !== overs) return;
    const quota = quotaFromPattern(pattern);
    // Two distributions can enforce identical caps (e.g. 3-2-2 and 3-2-1-1);
    // offering both would make the selected card ambiguous, so skip dupes.
    if (seenQuotas.has(quotaKey(quota))) return;
    seen.add(key); seenQuotas.add(quotaKey(quota));
    options.push({ pattern, quota, label, description: patternDescription(quota) });
  };
  // More bowlers share the overs: split one bowler's share in two.
  if (rec.length >= 2 && rec[1] >= 2) {
    const spread = [...rec];
    spread[1] -= 1; spread.push(1);
    add(spread.sort((a, b) => b - a), "More bowlers");
  }
  // Even split across the usual number of bowlers.
  const bowlers = Math.max(2, Math.ceil(overs / recQuota.normalMax));
  const even = Array.from({ length: bowlers }, (_, i) =>
    Math.floor(overs / bowlers) + (i < overs % bowlers ? 1 : 0)).filter((n) => n > 0);
  add(even, "Even split");
  return options;
}

export function quotaSummary(format: Format, overs: number, q: Quota): string {
  if (format === "long") return `Max ${plural(q.normalMax, "over")} per bowler (international rules)`;
  if (q.exceedCount === 0) return `Max ${plural(q.normalMax, "over")} per bowler`;
  return `Normal max ${plural(q.normalMax, "over")} · ${plural(q.exceedCount, "bowler")} may bowl up to ${plural(q.exceedMax, "over")}`;
}

/** Completed overs bowled per bowler in an innings (legal balls / 6). */
export function oversBowled(inn: Innings): Record<string, number> {
  const legal: Record<string, number> = {};
  for (const b of inn.balls) if (b.legal) legal[b.bowlerId] = (legal[b.bowlerId] ?? 0) + 1;
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(legal)) out[id] = Math.floor(n / 6);
  return out;
}

export interface BowlerEligibility { ok: boolean; reason?: string; bowled: number; remaining: number }

/** Can this bowler start a new over right now? Enforces quota + no consecutive overs. */
export function bowlerEligibility(
  inn: Innings, bowlerId: string, quota: Quota
): BowlerEligibility {
  const bowledMap = oversBowled(inn);
  const bowled = bowledMap[bowlerId] ?? 0;
  const hardMax = quota.exceedCount > 0 ? quota.exceedMax : quota.normalMax;
  let remaining = Math.max(0, hardMax - bowled);
  if (bowled >= quota.normalMax && quota.exceedCount > 0) {
    // Needs one of the limited "exceed" slots. A slot is consumed by any other
    // bowler who has already bowled beyond the normal max.
    const othersBeyond = Object.entries(bowledMap).filter(
      ([id, n]) => id !== bowlerId && n > quota.normalMax
    ).length;
    const selfBeyond = bowled > quota.normalMax;
    if (!selfBeyond && othersBeyond >= quota.exceedCount) remaining = 0;
  } else if (quota.exceedCount === 0) {
    remaining = Math.max(0, quota.normalMax - bowled);
  }
  if (inn.previousBowlerId === bowlerId && inn.balls.length > 0)
    return { ok: false, reason: "Bowled the previous over — no two overs in a row", bowled, remaining };
  if (bowled >= hardMax)
    return { ok: false, reason: `Quota finished (${hardMax}/${hardMax} overs)`, bowled, remaining: 0 };
  if (remaining <= 0)
    return { ok: false, reason: `Extra-over slots used up (normal max ${quota.normalMax})`, bowled, remaining: 0 };
  return { ok: true, bowled, remaining };
}

/* ---------------- Derived innings state ---------------- */

export interface BatterCard {
  playerId: string; runs: number; balls: number; fours: number; sixes: number;
  out: boolean; dismissal: string; /** striker only (the * in scorecards) */ batting: boolean; atCrease: boolean;
}
export interface BowlerCard {
  playerId: string; legalBalls: number; overs: string; maidens: number;
  runs: number; wickets: number; economy: number;
}
export interface InningsSummary {
  runs: number; wickets: number; legalBalls: number; oversText: string;
  extras: { wide: number; noball: number; bye: number; legbye: number; total: number };
  crr: number; thisOver: Ball[]; fallOfWickets: { score: number; wicket: number; overText: string; batterId: string }[];
  batting: BatterCard[]; bowling: BowlerCard[];
}

export const oversText = (legalBalls: number) =>
  `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

const WICKET_LABEL: Record<WicketType, string> = {
  bowled: "b", caught: "c", lbw: "lbw b", runout: "run out", stumped: "st",
  hitwicket: "hit wicket b", sixout: "hit a six, out (short pitch)", retired: "retired out",
};

export function summarise(inn: Innings, battingTeam?: Team, bowlingTeam?: Team): InningsSummary {
  let runs = 0, wickets = 0, legalBalls = 0;
  const extras = { wide: 0, noball: 0, bye: 0, legbye: 0, total: 0 };
  const bat = new Map<string, BatterCard>();
  const bowl = new Map<string, { legal: number; runs: number; wickets: number; overRuns: Map<number, number> }>();
  const fow: InningsSummary["fallOfWickets"] = [];
  const name = (team: Team | undefined, id: string) =>
    team?.players.find((p) => p.id === id)?.name ?? "Unknown player";

  const ensureBat = (id: string) => {
    if (!bat.has(id))
      bat.set(id, { playerId: id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: "", batting: false, atCrease: false });
    return bat.get(id)!;
  };

  for (const b of inn.balls) {
    runs += b.totalRuns;
    if (b.legal) legalBalls++;
    if (b.extraType) { extras[b.extraType] += b.extraRuns; extras.total += b.extraRuns; }
    const card = ensureBat(b.strikerId);
    if (b.extraType !== "wide") card.balls++;
    card.runs += b.batRuns;
    if (b.batRuns === 4) card.fours++;
    if (b.batRuns === 6) card.sixes++;
    ensureBat(b.nonStrikerId);

    if (!bowl.has(b.bowlerId)) bowl.set(b.bowlerId, { legal: 0, runs: 0, wickets: 0, overRuns: new Map() });
    const bw = bowl.get(b.bowlerId)!;
    if (b.legal) bw.legal++;
    const conceded = b.batRuns + (b.extraType === "wide" || b.extraType === "noball" ? b.extraRuns : 0);
    bw.runs += conceded;
    bw.overRuns.set(b.over, (bw.overRuns.get(b.over) ?? 0) + conceded);

    if (b.wicket) {
      wickets++;
      const out = ensureBat(b.wicket.batterId);
      out.out = true;
      const bowlerName = name(bowlingTeam, b.bowlerId);
      out.dismissal =
        b.wicket.type === "runout" ? `run out${b.wicket.fielder ? ` (${b.wicket.fielder})` : ""}`
        : b.wicket.type === "caught" ? `c ${b.wicket.fielder ?? "?"} b ${bowlerName}`
        : b.wicket.type === "stumped" ? `st ${b.wicket.fielder ?? "?"} b ${bowlerName}`
        : b.wicket.type === "sixout" ? WICKET_LABEL.sixout
        : b.wicket.type === "retired" ? "retired out"
        : `${WICKET_LABEL[b.wicket.type]} ${bowlerName}`;
      if (b.wicket.type !== "runout" && b.wicket.type !== "retired" && b.wicket.type !== "sixout")
        bw.wickets++;
      if (b.wicket.type === "sixout") bw.wickets++;
      fow.push({ score: runs, wicket: wickets, overText: oversText(legalBalls), batterId: b.wicket.batterId });
    }
  }
  for (const id of [inn.strikerId, inn.nonStrikerId]) if (id) ensureBat(id).atCrease = true;
  if (inn.strikerId) ensureBat(inn.strikerId).batting = true;

  const batting = [...bat.values()];
  const bowling: BowlerCard[] = [...bowl.entries()].map(([playerId, s]) => {
    let maidens = 0;
    // a maiden = a completed over (6 legal balls by this bowler) conceding 0
    const legalPerOver = new Map<number, number>();
    for (const b of inn.balls) if (b.bowlerId === playerId && b.legal)
      legalPerOver.set(b.over, (legalPerOver.get(b.over) ?? 0) + 1);
    for (const [ov, n] of legalPerOver) if (n === 6 && (s.overRuns.get(ov) ?? 0) === 0) maidens++;
    return {
      playerId, legalBalls: s.legal, overs: oversText(s.legal), maidens,
      runs: s.runs, wickets: s.wickets,
      economy: s.legal ? +(s.runs / (s.legal / 6)).toFixed(2) : 0,
    };
  });

  const currentOver = Math.floor(legalBalls / 6);
  // At an over boundary the next over has not started — never show the
  // previous over's balls as "this over".
  const thisOver = legalBalls > 0 && legalBalls % 6 === 0
    ? [] : inn.balls.filter((b) => b.over === currentOver);
  return {
    runs, wickets, legalBalls, oversText: oversText(legalBalls), extras,
    crr: legalBalls ? +(runs / (legalBalls / 6)).toFixed(2) : 0,
    thisOver, fallOfWickets: fow, batting, bowling,
  };
}

/* ---------------- Applying a delivery ---------------- */

export interface DeliveryInput {
  /** runs off the bat (or additional runs run for wide/bye/legbye) */
  runs: number;
  extraType?: ExtraType;
  wicketType?: WicketType;
  /** who is out — defaults to striker */
  outBatter?: "striker" | "nonStriker";
  fielder?: string;
  fielderId?: string;
}

export interface DeliveryResult {
  innings: Innings;
  event: "four" | "six" | "wicket" | "sixout" | null;
  error?: string;
}

export function newInnings(battingTeamId: string, bowlingTeamId: string): Innings {
  return {
    battingTeamId, bowlingTeamId, balls: [], strikerId: null, nonStrikerId: null,
    currentBowlerId: null, previousBowlerId: null, awaitingBatter: null,
    awaitingBowler: false, nextFreeHit: false, completed: false, started: false,
  };
}

export function applyDelivery(
  match: Pick<Match, "format" | "overs" | "playersPerSide">,
  innIn: Innings,
  input: DeliveryInput,
  target?: number
): DeliveryResult {
  const inn: Innings = JSON.parse(JSON.stringify(innIn));
  if (!inn.strikerId || !inn.nonStrikerId || !inn.currentBowlerId)
    return { innings: innIn, event: null, error: "Pick the batters and bowler first" };
  if (inn.completed) return { innings: innIn, event: null, error: "Innings complete" };

  const freeHit = inn.nextFreeHit;
  if (freeHit && input.wicketType && input.wicketType !== "runout")
    return { innings: innIn, event: null, error: "Only a run out is possible on a free hit" };

  const before = summarise(inn);
  const over = Math.floor(before.legalBalls / 6);
  let batRuns = 0, extraRuns = 0, legal = true, totalRuns = 0;
  let wicketType = input.wicketType;
  let event: DeliveryResult["event"] = null;

  switch (input.extraType) {
    case "wide":
      legal = false; extraRuns = 1 + input.runs; totalRuns = extraRuns; break;
    case "noball":
      legal = false; batRuns = input.runs; extraRuns = 1; totalRuns = 1 + input.runs; break;
    case "bye": case "legbye":
      extraRuns = input.runs; totalRuns = input.runs; break;
    default:
      batRuns = input.runs; totalRuns = input.runs;
  }

  // Short pitch house rule: hitting a six off a legal ball = batter OUT, no runs.
  const sixOut = match.format === "short" && !input.extraType && input.runs === 6 && !wicketType;
  if (sixOut) {
    wicketType = "sixout"; batRuns = 0; totalRuns = 0; event = "sixout";
  } else if (wicketType) event = "wicket";
  else if (batRuns === 4) event = "four";
  else if (batRuns === 6) event = "six";

  const outId = wicketType
    ? (input.outBatter === "nonStriker" ? inn.nonStrikerId : inn.strikerId)
    : undefined;

  const label = sixOut ? "6W"
    : wicketType && totalRuns === 0 ? "W"
    : input.extraType === "wide" ? (input.runs ? `wd+${input.runs}` : "wd")
    : input.extraType === "noball" ? (input.runs ? `nb+${input.runs}` : "nb")
    : input.extraType === "bye" ? `${input.runs}b`
    : input.extraType === "legbye" ? `${input.runs}lb`
    : wicketType ? `W+${totalRuns}`
    : String(totalRuns);

  const ball: Ball = {
    id: uid(), strikerId: inn.strikerId, nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.currentBowlerId, batRuns, extraType: input.extraType,
    extraRuns, totalRuns, legal, freeHit,
    wicket: wicketType ? { type: wicketType, batterId: outId!, fielder: input.fielder, fielderId: input.fielderId } : undefined,
    label, over,
  };
  inn.balls.push(ball);

  // Strike rotation: odd completed runs swap ends.
  const crossed = input.extraType === "wide" ? input.runs : totalRuns - (input.extraType === "noball" ? 1 : 0);
  if (crossed % 2 === 1) [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];

  // Free hit next ball: long pitch only.
  inn.nextFreeHit = match.format === "long" && input.extraType === "noball";

  const after = summarise(inn);
  const allOut = after.wickets >= match.playersPerSide - 1;
  const oversDone = after.legalBalls >= match.overs * 6;
  const targetReached = target !== undefined && after.runs >= target;

  if (wicketType && !allOut && !oversDone && !targetReached) {
    inn.awaitingBatter = inn.strikerId === outId ? "striker" : "nonStriker";
    if (inn.awaitingBatter === "striker") inn.strikerId = null; else inn.nonStrikerId = null;
  }

  if (legal && after.legalBalls % 6 === 0 && !oversDone && !allOut && !targetReached) {
    [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
    if (inn.awaitingBatter)
      inn.awaitingBatter = inn.awaitingBatter === "striker" ? "nonStriker" : "striker";
    inn.previousBowlerId = inn.currentBowlerId;
    inn.currentBowlerId = null;
    inn.awaitingBowler = true;
  }

  if (allOut || oversDone || targetReached) {
    inn.completed = true;
    inn.awaitingBatter = null; inn.awaitingBowler = false;
  }
  return { innings: inn, event };
}

/** Undo last ball by replaying the innings without it (keeps state consistent). */
export function undoLastBall(
  match: Pick<Match, "format" | "overs" | "playersPerSide">,
  inn: Innings, openers: { strikerId: string; nonStrikerId: string; bowlerId: string },
  target?: number
): Innings {
  const balls = inn.balls.slice(0, -1);
  let cur = newInnings(inn.battingTeamId, inn.bowlingTeamId);
  cur.started = true;
  cur.strikerId = openers.strikerId; cur.nonStrikerId = openers.nonStrikerId;
  cur.currentBowlerId = openers.bowlerId;
  for (const b of balls) {
    if (cur.awaitingBatter) {
      // the batter who faced/held the other end on this ball is the incoming batter
      const incoming = cur.awaitingBatter === "striker" ? b.strikerId : b.nonStrikerId;
      if (cur.awaitingBatter === "striker") cur.strikerId = incoming; else cur.nonStrikerId = incoming;
      cur.awaitingBatter = null;
    }
    if (cur.awaitingBowler) { cur.currentBowlerId = b.bowlerId; cur.awaitingBowler = false; }
    const outBatter = b.wicket
      ? (b.wicket.batterId === cur.nonStrikerId && b.wicket.batterId !== cur.strikerId ? "nonStriker" : "striker")
      : undefined;
    const input: DeliveryInput = {
      runs: b.extraType === "wide" ? b.extraRuns - 1
        : b.extraType === "bye" || b.extraType === "legbye" ? b.extraRuns
        : b.wicket?.type === "sixout" ? 6 : b.batRuns,
      extraType: b.extraType,
      wicketType: b.wicket?.type === "sixout" ? undefined : b.wicket?.type,
      outBatter, fielder: b.wicket?.fielder, fielderId: b.wicket?.fielderId,
    };
    cur = applyDelivery(match, cur, input, target).innings;
  }
  // Restore the selections the scorer had already made before the undone ball.
  const removed = inn.balls[inn.balls.length - 1];
  if (removed && cur.awaitingBatter) {
    const incoming = cur.awaitingBatter === "striker" ? removed.strikerId : removed.nonStrikerId;
    if (cur.awaitingBatter === "striker") cur.strikerId = incoming; else cur.nonStrikerId = incoming;
    cur.awaitingBatter = null;
  }
  if (removed && cur.awaitingBowler) {
    cur.currentBowlerId = removed.bowlerId; cur.awaitingBowler = false;
  }
  return cur;
}

/* ---------------- Match result / points table ---------------- */

export function matchResult(match: Match, teams: Team[]): { text: string; winnerId?: string } {
  if (match.innings.length < 2 || !match.innings[1].completed) return { text: "" };
  const [a, b] = match.innings;
  const sa = summarise(a), sb = summarise(b);
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? id;
  if (sa.runs === sb.runs) return { text: "Match tied" };
  if (sb.runs > sa.runs) {
    const wktsLeft = match.playersPerSide - 1 - sb.wickets;
    const ballsLeft = match.overs * 6 - sb.legalBalls;
    return {
      winnerId: b.battingTeamId,
      text: `${nameOf(b.battingTeamId)} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"} (${ballsLeft} ball${ballsLeft === 1 ? "" : "s"} left)`,
    };
  }
  const margin = sa.runs - sb.runs;
  return { winnerId: a.battingTeamId, text: `${nameOf(a.battingTeamId)} won by ${margin} run${margin === 1 ? "" : "s"}` };
}

export interface TableRow {
  teamId: string; played: number; won: number; lost: number; tied: number;
  points: number; nrr: number; runsFor: number; oversFor: number; runsAgainst: number; oversAgainst: number;
}

export function pointsTable(matches: Match[], teamIds: string[]): TableRow[] {
  const rows = new Map<string, TableRow>();
  for (const id of teamIds)
    rows.set(id, { teamId: id, played: 0, won: 0, lost: 0, tied: 0, points: 0, nrr: 0, runsFor: 0, oversFor: 0, runsAgainst: 0, oversAgainst: 0 });
  for (const m of matches) {
    if (m.status !== "completed" || (m.stage !== "league" && m.stage !== "group") || m.innings.length < 2) continue;
    const [ia, ib] = m.innings;
    const sa = summarise(ia), sb = summarise(ib);
    const ra = rows.get(ia.battingTeamId), rb = rows.get(ib.battingTeamId);
    if (!ra || !rb) continue;
    ra.played++; rb.played++;
    // All out = deemed to have faced the full quota of overs (standard NRR rule).
    const oversFaced = (s: ReturnType<typeof summarise>) =>
      s.wickets >= m.playersPerSide - 1 ? m.overs : s.legalBalls / 6;
    ra.runsFor += sa.runs; ra.oversFor += oversFaced(sa);
    ra.runsAgainst += sb.runs; ra.oversAgainst += oversFaced(sb);
    rb.runsFor += sb.runs; rb.oversFor += oversFaced(sb);
    rb.runsAgainst += sa.runs; rb.oversAgainst += oversFaced(sa);
    if (sa.runs === sb.runs) { ra.tied++; rb.tied++; ra.points++; rb.points++; }
    else if (sa.runs > sb.runs) { ra.won++; rb.lost++; ra.points += 2; }
    else { rb.won++; ra.lost++; rb.points += 2; }
  }
  for (const r of rows.values())
    r.nrr = +(((r.oversFor ? r.runsFor / r.oversFor : 0) - (r.oversAgainst ? r.runsAgainst / r.oversAgainst : 0))).toFixed(3);
  return [...rows.values()].sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won);
}

/* ---------------- Knockout / qualification ---------------- */

export interface KnockoutPlan {
  /** semi-final pairings by table position (team ids), may be empty */
  semis: [string, string][];
  /** team that goes straight to the final (3-team tournaments) */
  byeTeamId?: string;
  /** direct final pairing (2-team tournaments) */
  directFinal?: [string, string];
}

/** Knockout path for any team count: 2 teams go straight to a final,
 *  3 teams play 2nd v 3rd with 1st getting a bye to the final,
 *  4+ teams play semi-finals 1v4 and 2v3. */
export function knockoutPlan(rankedTeamIds: string[]): KnockoutPlan {
  if (rankedTeamIds.length < 2) return { semis: [] };
  if (rankedTeamIds.length === 2)
    return { semis: [], directFinal: [rankedTeamIds[0], rankedTeamIds[1]] };
  if (rankedTeamIds.length === 3)
    return { semis: [[rankedTeamIds[1], rankedTeamIds[2]]], byeTeamId: rankedTeamIds[0] };
  return { semis: [[rankedTeamIds[0], rankedTeamIds[3]], [rankedTeamIds[1], rankedTeamIds[2]]] };
}

/** How many table positions reach the knockout stage. */
export function qualifyingSpots(teamCount: number): number {
  if (teamCount < 2) return 0;
  return Math.min(4, teamCount);
}

/** Show a QUALIFY badge only once matches have been played and only when
 *  qualifying actually separates teams (not when everyone qualifies). */
export function showQualifyBadge(index: number, teamCount: number, anyPlayed: boolean): boolean {
  return anyPlayed && qualifyingSpots(teamCount) < teamCount && index < qualifyingSpots(teamCount);
}

/* ---------------- Creation flow helpers ---------------- */

/** Fill a squad list to `playersPerSide`: names given beforehand are kept,
 *  blanks/skipped slots become Player 1, Player 2, Player 3... */
export function squadNames(names: (string | undefined)[], playersPerSide: number): string[] {
  return Array.from({ length: playersPerSide }, (_, i) => {
    const name = names[i]?.trim();
    return name ? name : `Player ${i + 1}`;
  });
}

/** Who bats first, from the toss: winner chooses to bat or bowl. */
export function tossBattingFirst(
  teamAId: string, teamBId: string, winnerId: string, decision: "bat" | "bowl"
): string {
  if (decision === "bat") return winnerId;
  return winnerId === teamAId ? teamBId : teamAId;
}

export type BallOverlayKind =
  | "runs" | "four" | "six" | "wicket" | "sixout" | "wide" | "noball"
  | "bye" | "legbye" | "innings" | "result";

export interface BallOverlay { kind: BallOverlayKind; title: string; subtitle?: string }

/** Big on-screen announcement for a delivery. Every ball gets one EXCEPT a
 *  dot ball (legal, no runs, no wicket), which returns null. */
export function ballOverlay(
  format: Format,
  input: DeliveryInput,
  opts: { inningsCompleted?: boolean; resultText?: string } = {}
): BallOverlay | null {
  const sixOut = format === "short" && !input.extraType && input.runs === 6 && !input.wicketType;
  const endNote = opts.resultText
    ? opts.resultText
    : opts.inningsCompleted ? "Innings complete" : undefined;

  if (sixOut)
    return { kind: "sixout", title: "OUT!", subtitle: endNote ?? "Hit a six — out in short pitch" };
  if (input.wicketType) {
    const how = input.wicketType === "runout" ? "Run out"
      : input.wicketType === "caught" ? "Caught"
      : input.wicketType === "bowled" ? "Bowled"
      : input.wicketType === "lbw" ? "LBW"
      : input.wicketType === "stumped" ? "Stumped"
      : input.wicketType === "hitwicket" ? "Hit wicket" : "Out";
    return { kind: "wicket", title: "OUT!", subtitle: endNote ?? how };
  }
  if (input.extraType === "wide")
    return { kind: "wide", title: "WIDE", subtitle: endNote ?? "Extra run · ball again" };
  if (input.extraType === "noball")
    return {
      kind: "noball", title: "NO BALL",
      subtitle: endNote ?? (format === "long"
        ? "Free hit next ball"
        : "Extra run · ball again"),
    };
  if (input.extraType === "bye" || input.extraType === "legbye") {
    if (input.runs === 0) return null;
    return {
      kind: input.extraType,
      title: input.extraType === "bye" ? "BYE" : "LEG BYE",
      subtitle: endNote ?? `${input.runs} run${input.runs === 1 ? "" : "s"}`,
    };
  }
  if (input.runs === 0) return null; // dot ball — no overlay at all
  if (opts.resultText) return { kind: "result", title: "RESULT", subtitle: opts.resultText };
  if (opts.inningsCompleted && input.runs < 4)
    return { kind: "innings", title: "INNINGS COMPLETE", subtitle: undefined };
  if (input.runs === 4) return { kind: "four", title: "FOUR!", subtitle: endNote ?? "Cracked through the covers" };
  if (input.runs === 6) return { kind: "six", title: "SIX!", subtitle: endNote ?? "Into the crowd — huge hit" };
  return {
    kind: "runs",
    title: input.runs === 1 ? "1 RUN" : `${input.runs} RUNS`,
    subtitle: endNote ?? (input.runs >= 2 ? "Great running between the wickets" : undefined),
  };
}
