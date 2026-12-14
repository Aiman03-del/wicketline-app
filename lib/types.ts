export type Format = "long" | "short";
export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketType =
  | "bowled" | "caught" | "lbw" | "runout" | "stumped" | "hitwicket" | "sixout" | "retired";

export interface Player { id: string; name: string; role: string; /** squad extra beyond the playing side */ extra?: boolean }
export interface Team { id: string; name: string; short: string; color: string; players: Player[] }

/** Bowling quota: everyone may bowl `normalMax` overs; up to `exceedCount`
 *  bowlers may go beyond that, up to `exceedMax` overs. */
export interface Quota { normalMax: number; exceedCount: number; exceedMax: number }

export type TournamentType =
  | "league" | "knockout" | "league-knockout" | "playoffs"
  | "groups-knockout" | "double-league";

export interface Tournament {
  id: string; name: string; format: Format; overs: number; playersPerSide: number;
  quota: Quota; teamIds: string[]; venue: string; createdAt: string;
  /** competition format; absent on older tournaments = league-knockout */
  type?: TournamentType;
  /** groups-knockout: [Group A team ids, Group B team ids] */
  groups?: string[][];
  /** knockout: top seeds that skip the preliminary round */
  byes?: string[];
}

export interface Wicket {
  type: WicketType; batterId: string;
  /** fielder display name (catch / run out / stumping), if recorded */
  fielder?: string;
  /** fielder player id — used for Man of the Match fielding points */
  fielderId?: string;
}

export interface Ball {
  id: string;
  strikerId: string; nonStrikerId: string; bowlerId: string;
  batRuns: number;            // runs credited to the batter
  extraType?: ExtraType;
  extraRuns: number;          // penalty + bye/legbye/wide runs (not credited to batter)
  totalRuns: number;          // runs added to team total
  legal: boolean;             // counts toward the over
  freeHit: boolean;           // this ball was a free hit
  wicket?: Wicket;
  label: string;              // e.g. "1", "4", "W", "wd", "nb+2", "6W"
  over: number;               // 0-based over number
}

export interface Innings {
  battingTeamId: string; bowlingTeamId: string;
  balls: Ball[];
  strikerId: string | null; nonStrikerId: string | null;
  currentBowlerId: string | null; previousBowlerId: string | null;
  /** set when a wicket falls / over ends and the scorer must pick someone */
  awaitingBatter: "striker" | "nonStriker" | null;
  awaitingBowler: boolean;
  nextFreeHit: boolean;
  completed: boolean;
  started: boolean;
}

export type MatchStatus = "upcoming" | "live" | "completed";
export type Stage = "league" | "group" | "quarter" | "semi" | "qualifier1" | "eliminator" | "qualifier2" | "final" | "friendly";

export interface Match {
  id: string; tournamentId?: string; name: string;
  format: Format; overs: number; playersPerSide: number; quota: Quota;
  teamAId: string; teamBId: string; venue: string; date: string;
  status: MatchStatus; stage: Stage;
  battingFirstId?: string;
  toss?: { winnerId: string; decision: "bat" | "bowl" };
  innings: Innings[];
  result?: string; winnerId?: string;
  /** Supervisor's Man of the Match override (player id). When absent, the
   *  award is decided automatically by points — see lib/awards.ts. */
  manOfMatchId?: string;
}

export interface AppData { teams: Team[]; tournaments: Tournament[]; matches: Match[] }

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
