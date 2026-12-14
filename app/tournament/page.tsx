"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useStore } from "@/lib/store";
import { plural, pointsTable, quotaSummary } from "@/lib/engine";
import { championId, nextStage, tournamentType, typeLabel } from "@/lib/formats";
import { tournamentAwardStandings } from "@/lib/awards";
import type { Match } from "@/lib/types";
import { uid } from "@/lib/types";
import { EmptyState, fadeUp, inningsLine, LoadingSkeleton, MatchCard, TeamBadge, btnGhost, btnPrimary } from "@/components/ui";
import { TournamentCodePanel } from "@/components/join-code";
import { TournamentRoom } from "@/components/tournament-room";
import { normalizeJoinCode } from "@/lib/join-code";

const TABS = [
  ["fixtures", "Fixtures"], ["table", "Points table"], ["awards", "Awards"],
  ["bracket", "Knockout"], ["teams", "Teams"],
] as const;

function BracketCard({ match, teams, label }: { match?: Match; teams: ReturnType<typeof useStore>["data"] extends infer D ? (D extends { teams: infer T } ? T : never) : never; label: string }) {
  if (!match)
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface p-4 text-center text-sm text-muted">
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide">{label}</p>To be decided
      </div>
    );
  const a = teams.find((t) => t.id === match.teamAId); const b = teams.find((t) => t.id === match.teamBId);
  return (
    <Link href={`/match?id=${match.id}`}
      className="block rounded-2xl border border-line bg-surface p-4 transition hover:border-brand/50">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">{label} · {match.status}</p>
      {[a, b].map((team) => (
        <div key={team?.id} className="flex items-center gap-2.5 py-1">
          <TeamBadge team={team} size={28} />
          <span className={`flex-1 truncate text-sm ${match.winnerId === team?.id ? "font-extrabold" : "font-medium"}`}>{team?.name}</span>
          <span className="score-num text-sm font-bold">{match.status === "upcoming" ? "" : inningsLine(match, team!.id)}</span>
        </div>
      ))}
      {match.result && <p className="mt-1.5 text-[13px] text-muted">{match.result}</p>}
    </Link>
  );
}

function TournamentDetail() {
  const params = useSearchParams();
  const id = params.get("id");
  const code = normalizeJoinCode(params.get("code") ?? "");
  const { data, update } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("fixtures");
  if (!data) return <LoadingSkeleton />;
  const t = data.tournaments.find((x) => x.id === id);
  // Room link with a join code: anyone can view/join, no login. If it is
  // already in this device's data (owner/member), the normal page below
  // shows the big code panel instead.
  if (code && !t) return <TournamentRoom code={code} />;
  if (!t) return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <EmptyState title="Tournament not found" hint="The link may be wrong, or the tournament may have been deleted."
        action={<Link href="/tournaments" className={btnPrimary}>View all tournaments</Link>} />
    </div>
  );
  const matches = data.matches.filter((m) => m.tournamentId === t.id);
  const type = tournamentType(t);
  const table = pointsTable(matches, t.teamIds);
  const groupTables = (t.groups ?? []).map((g) => pointsTable(matches, g));
  const awardRows = tournamentAwardStandings(matches, data.teams);
  const champId = championId(t, matches, table.map((r) => r.teamId));
  const champion = champId ? data.teams.find((x) => x.id === champId) : undefined;
  const teamName = (tid: string) => data.teams.find((x) => x.id === tid);
  const upcoming = nextStage(t, matches, table.map((r) => r.teamId),
    groupTables.map((g) => g.map((r) => r.teamId)));
  const koMatches = matches.filter((m) =>
    ["quarter", "semi", "qualifier1", "eliminator", "qualifier2", "final"].includes(m.stage));
  const mkMatch = (a: string, b: string, stage: Match["stage"], name: string): Match => ({
    id: uid(), tournamentId: t.id, name, format: t.format, overs: t.overs,
    playersPerSide: t.playersPerSide, quota: t.quota, teamAId: a, teamBId: b,
    venue: t.venue, date: new Date().toISOString().slice(0, 10),
    status: "upcoming", stage, innings: [],
  });
  const makeNextStage = () => {
    if (!upcoming) return;
    update((d) => {
      const ms = d.matches.filter((m) => m.tournamentId === t.id);
      const tbl = pointsTable(ms, t.teamIds);
      const gt = (t.groups ?? []).map((g) => pointsTable(ms, g));
      const next = nextStage(t, ms, tbl.map((r) => r.teamId), gt.map((g) => g.map((r) => r.teamId)));
      if (!next) return d;
      for (const f of next.fixtures) {
        const a = teamName(f.a), b = teamName(f.b);
        d.matches.push(mkMatch(f.a, f.b, f.stage,
          f.name && a && b ? `${f.name} · ${a.name} vs ${b.name}` : f.name ?? "Match"));
      }
      return d;
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-3">
      <motion.div {...fadeUp}>
        <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-accent">
          {typeLabel(type)} · {t.format === "short" ? "Short pitch" : "Long pitch"} · {plural(t.overs, "over")} · {t.playersPerSide} players a side
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight md:text-4xl">{t.name}</h1>
        <p className="mt-1.5 text-muted">{t.venue} · Bowling: {quotaSummary(t.format, t.overs, t.quota)}</p>
        {champion && (
          <motion.p initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-accent/15 px-4 py-2.5 font-extrabold text-accent">
            Champion: {champion.name}
          </motion.p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/create?tab=match&tournament=${t.id}`} className={btnPrimary}>
            Add a match to this tournament
          </Link>
          <Link href="/rules" className={btnGhost}>Match rules</Link>
        </div>
        <TournamentCodePanel tournamentId={t.id} />
      </motion.div>

      <div className="mt-3 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1.5" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`relative min-h-11 flex-1 whitespace-nowrap rounded-xl px-3 text-sm font-bold transition ${tab === key ? "text-white" : "text-muted hover:text-ink"}`}>
            {tab === key && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-xl bg-brand"
              transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }} className="py-6">
          {tab === "fixtures" && (
            matches.length === 0
              ? <EmptyState title="No matches yet" hint="Add the first match — fixtures will appear here."
                  action={<Link href={`/create?tab=match&tournament=${t.id}`} className={btnPrimary}>Add match</Link>} />
              : <div className="grid gap-4 sm:grid-cols-2">
                  {matches.map((m, i) => <MatchCard key={m.id} match={m} teams={data.teams} index={i} />)}
                </div>
          )}

          {tab === "table" && (
            <div className="space-y-5">
              {(type === "groups-knockout" && groupTables.length === 2
                ? groupTables.map((rows, gi) => ({ title: gi === 0 ? "Group A" : "Group B", rows }))
                : [{ title: "Points table", rows: table }]).map(({ title, rows }) => (
                <div key={title} className="rounded-2xl border border-line bg-surface">
                  <h2 className="border-b border-line px-4 py-3 font-extrabold">{title}</h2>
                  <table className="w-full text-[12px] sm:text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-muted">
                        <th className="px-2 py-3 sm:px-4">#</th><th className="px-1 py-3">Team</th>
                        <th className="px-1 py-3 text-center">P</th><th className="px-1 py-3 text-center">W</th>
                        <th className="px-1 py-3 text-center">L</th><th className="px-1 py-3 text-center">T</th>
                        <th className="px-1 py-3 text-center">Pts</th><th className="px-2 py-3 text-right sm:px-4">NRR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => {
                        const team = teamName(row.teamId);
                        const qualifies = rows.some((r) => r.played > 0) && (
                          type === "groups-knockout" ? i < 2
                          : type === "playoffs" ? i < 4
                          : type === "league-knockout" ? i < Math.min(4, t.teamIds.length) && t.teamIds.length > 4
                          : false);
                        return (
                          <motion.tr key={row.teamId} layout
                            transition={{ type: "spring", stiffness: 300, damping: 30 }}
                            className={`border-b border-line/60 last:border-0 ${qualifies ? "bg-brand/[0.04]" : ""}`}>
                            <td className="px-2 py-3 font-bold text-muted sm:px-4">{i + 1}</td>
                            <td className="px-1 py-3">
                              <span className="flex items-center gap-1.5 font-bold">
                                <TeamBadge team={team} size={24} />
                                <span className="min-w-0">
                                  <span className="block truncate">{team?.name}</span>
                                  {qualifies &&
                                    <span className="rounded bg-brand/10 px-1 py-0.5 text-[9px] font-bold text-brand">QUALIFY</span>}
                                </span>
                              </span>
                            </td>
                            <td className="score-num px-1 py-3 text-center">{row.played}</td>
                            <td className="score-num px-1 py-3 text-center">{row.won}</td>
                            <td className="score-num px-1 py-3 text-center">{row.lost}</td>
                            <td className="score-num px-1 py-3 text-center">{row.tied}</td>
                            <td className="score-num px-1 py-3 text-center font-extrabold">{row.points}</td>
                            <td className="score-num px-2 py-3 text-right font-semibold sm:px-4">
                              {row.nrr >= 0 ? "+" : ""}{row.nrr.toFixed(3)}
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
              <p className="px-1 text-[12px] text-muted">
                Win = 2 points, tie = 1 point. For NRR, an all-out innings counts as the full overs.{" "}
                {type === "league" || type === "double-league"
                  ? "Top of the table after all matches is the champion."
                  : type === "knockout" ? "Knockout tournament — no league table."
                  : type === "playoffs" ? "Top 4 reach the playoffs: Qualifier 1 (1st v 2nd), Eliminator (3rd v 4th), Qualifier 2, Final."
                  : type === "groups-knockout" ? "Top 2 from each group reach the semi-finals (A1 v B2, B1 v A2)."
                  : t.teamIds.length <= 2 ? "Both teams go straight to the final."
                  : t.teamIds.length === 3 ? "1st place goes straight to the final; 2nd plays 3rd in the semi-final."
                  : t.teamIds.length === 4 ? "All 4 teams reach the semi-finals (1st v 4th, 2nd v 3rd)."
                  : "Top 4 teams reach the semi-finals."}
              </p>
            </div>
          )}
          {tab === "awards" && (
            awardRows.length === 0
              ? <EmptyState title="No award points yet"
                  hint="Player of the Tournament points add up from every completed match — finish a match to start the standings." />
              : <div className="rounded-2xl border border-line bg-surface">
                  <h2 className="border-b border-line px-4 py-3 font-extrabold">Player of the Tournament</h2>
                  <table className="w-full text-[12px] sm:text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-muted">
                        <th className="px-4 py-3">#</th><th className="px-2 py-3">Player</th>
                        <th className="px-2 py-3 text-center">Matches</th>
                        <th className="px-2 py-3 text-center">Runs</th>
                        <th className="px-2 py-3 text-center">Wickets</th>
                        <th className="px-2 py-3 text-center">Man of the Match</th>
                        <th className="px-4 py-3 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {awardRows.map((row, i) => (
                        <tr key={row.playerId} className={`border-b border-line/60 last:border-0 ${i === 0 ? "bg-accent/10" : ""}`}>
                          <td className="px-2 py-3 font-bold text-muted sm:px-4">{i + 1}</td>
                          <td className="px-2 py-3">
                            <span className="font-bold">{row.name}</span>
                            {i === 0 && <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent">LEADING</span>}
                            <span className="block text-[12px] text-muted">{row.teamName}</span>
                          </td>
                          <td className="score-num px-2 py-3 text-center">{row.matches}</td>
                          <td className="score-num px-2 py-3 text-center">{row.runs}</td>
                          <td className="score-num px-2 py-3 text-center">{row.wickets}</td>
                          <td className="score-num px-2 py-3 text-center">{row.awards}</td>
                          <td className="score-num px-4 py-3 text-right font-extrabold">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="px-4 py-3 text-[12px] text-muted">
                    Same points as Man of the Match, added up over every completed match in this tournament.
                  </p>
                </div>
          )}

          {tab === "bracket" && (
            <div>
              {type === "league" || type === "double-league" ? (
                <EmptyState title="No knockout stage"
                  hint="This is a league tournament — the team on top of the points table after all matches is the champion." />
              ) : koMatches.length === 0 ? (
                <EmptyState title="Knockout stage has not started"
                  hint={type === "knockout"
                    ? "Knockout fixtures appear here."
                    : "Play the league matches first, then create the next stage from here."} />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {koMatches.map((m) => (
                    <BracketCard key={m.id} match={m} teams={data.teams}
                      label={m.name.split(" · ")[0]} />
                  ))}
                </div>
              )}
              <div className={`mt-5 rounded-2xl border p-5 text-center ${champion ? "border-accent/50 bg-accent/10" : "border-dashed border-line bg-surface"}`}>
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Champion</p>
                {champion ? (
                  <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 18 }} className="mt-2">
                    <TeamBadge team={champion} size={52} />
                    <p className="mt-2 font-extrabold">{champion.name}</p>
                  </motion.div>
                ) : <p className="mt-2 text-sm text-muted">
                  {type === "league" || type === "double-league"
                    ? "Decided when all league matches are done" : "Decided after the final"}</p>}
              </div>
              {upcoming && (
                <div className="mt-6">
                  <button onClick={makeNextStage} className={btnPrimary}>{upcoming.label}</button>
                </div>
              )}
            </div>
          )}
          {tab === "teams" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {t.teamIds.map((tid) => {
                const team = teamName(tid);
                if (!team) return null;
                return (
                  <div key={tid} className="rounded-2xl border border-line bg-surface p-5">
                    <div className="mb-3 flex items-center gap-3">
                      <TeamBadge team={team} size={40} />
                      <h3 className="font-extrabold">{team.name}</h3>
                    </div>
                    <ul className="space-y-1 text-sm">
                      {team.players.map((p, i) => (
                        <li key={p.id} className="flex justify-between gap-3 border-b border-line/50 py-1.5 last:border-0">
                          <span>{i + 1}. {p.name}</span><span className="text-muted">{p.role}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function TournamentPage() {
  return <Suspense fallback={<LoadingSkeleton />}><TournamentDetail /></Suspense>;
}
