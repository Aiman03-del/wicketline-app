"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Link2, PencilLine, Play } from "lucide-react";
import { useStore } from "@/lib/store";
import { plural, quotaSummary, summarise } from "@/lib/engine";
import { BallChip, EmptyState, fadeUp, LoadingSkeleton, ScoreFlip, TeamBadge, btnGhost, btnPrimary } from "@/components/ui";
import { ManOfMatchCard } from "@/components/motm";
import { ShareLive } from "@/components/cloud-ui";
import type { Match } from "@/lib/types";

function MatchCentre() {
  const id = useSearchParams().get("id");
  const { data, update } = useStore();
  const [innTab, setInnTab] = useState(0);
  const [copied, setCopied] = useState(false);
  if (!data) return <LoadingSkeleton />;
  const match = data.matches.find((m) => m.id === id);
  if (!match) return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <EmptyState title="Match not found" hint="This match may have been deleted, or the link is wrong."
        action={<Link href="/" className={btnPrimary}>Go home</Link>} />
    </div>
  );
  const teamA = data.teams.find((t) => t.id === match.teamAId);
  const teamB = data.teams.find((t) => t.id === match.teamBId);
  const tournament = data.tournaments.find((t) => t.id === match.tournamentId);
  const curInn = match.innings[match.innings.length - 1];
  const cur = curInn ? summarise(curInn) : null;
  const target = match.innings.length === 2 ? summarise(match.innings[0]).runs + 1 : undefined;
  const shownInn = match.innings[Math.min(innTab, match.innings.length - 1)];
  const batTeam = shownInn ? data.teams.find((t) => t.id === shownInn.battingTeamId) : undefined;
  const bowlTeam = shownInn ? data.teams.find((t) => t.id === shownInn.bowlingTeamId) : undefined;
  // Pass both teams so dismissal text resolves bowler/fielder NAMES.
  const shown = shownInn ? summarise(shownInn, batTeam, bowlTeam) : null;
  const playerName = (pid: string) =>
    [...(batTeam?.players ?? []), ...(bowlTeam?.players ?? [])].find((p) => p.id === pid)?.name ?? "Unknown player";
  const firstInningsDone = match.innings.length === 1 && match.innings[0].completed;
  const firstSummary = firstInningsDone ? summarise(match.innings[0]) : null;
  const chasingTeam = firstInningsDone
    ? data.teams.find((t) => t.id === match.innings[0].bowlingTeamId) : undefined;
  const rrr = target && cur && match.status === "live" && match.overs * 6 - cur.legalBalls > 0
    ? ((target - cur.runs) / ((match.overs * 6 - cur.legalBalls) / 6)).toFixed(2) : null;

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard unavailable */ }
  };

  // Manhattan: runs per over of shown innings
  const perOver: number[] = [];
  if (shownInn) for (const b of shownInn.balls) perOver[b.over] = (perOver[b.over] ?? 0) + b.totalRuns;
  const maxOver = Math.max(6, ...perOver);

  return (
    <div className="mx-auto max-w-5xl px-4 py-3">
      <motion.div {...fadeUp}>
        <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-accent">
          {tournament ? <Link href={`/tournament?id=${tournament.id}`} className="hover:underline">{tournament.name}</Link> : "Friendly match"}
          {" · "}{match.format === "short" ? "Short pitch" : "Long pitch"} · {plural(match.overs, "over")}
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{teamA?.name} vs {teamB?.name}</h1>
        <p className="mt-1 text-muted">
          {match.venue} · {new Date(match.date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          {" · "}Bowling: {quotaSummary(match.format, match.overs, match.quota)}
        </p>
        {match.toss && (
          <p className="mt-1 font-semibold">
            {(match.toss.winnerId === teamA?.id ? teamA : teamB)?.name} won the toss and chose to{" "}
            {match.toss.decision === "bat" ? "bat" : "bowl"} first.
          </p>
        )}
      </motion.div>

      <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.05 }}
        className="mt-6 rounded-2xl border border-line bg-surface p-5 md:p-7">
        {[teamA, teamB].map((team) => {
          const inn = match.innings.find((i) => i.battingTeamId === team?.id);
          const s = inn?.started ? summarise(inn) : null;
          const isBatting = match.status === "live" && curInn?.battingTeamId === team?.id;
          return (
            <div key={team?.id} className="flex items-center gap-3.5 py-2.5">
              <TeamBadge team={team} size={46} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-extrabold">
                  {team?.name}
                  {isBatting && <span className="ml-2 rounded bg-live/10 px-1.5 py-0.5 align-middle text-[11px] font-bold uppercase text-live">Batting</span>}
                </p>
                <p className="text-sm text-muted">{s ? `CRR ${s.crr}` : "Batting has not started yet"}</p>
              </div>
              <p className="text-right">
                <ScoreFlip value={s ? `${s.runs}/${s.wickets}` : "—"} className="text-3xl font-extrabold md:text-4xl" />
                {s && <span className="score-num block text-sm font-semibold text-muted">({s.oversText} {s.legalBalls === 6 ? "over" : "overs"})</span>}
              </p>
            </div>
          );
        })}
        <div className="mt-3 border-t border-line pt-4">
          <p className={`text-[15px] font-bold ${match.status === "live" ? "text-live" : ""}`}>
            {match.status === "completed" ? match.result
              : firstInningsDone && firstSummary
                ? `Innings complete · Target ${firstSummary.runs + 1} — ${chasingTeam?.name} needs ${plural(firstSummary.runs + 1, "run")} off ${plural(match.overs, "over")} to win`
                : match.status === "live" && cur
                  ? target
                    ? `Target ${target} · Need ${plural(Math.max(0, target - cur.runs), "run")} off ${plural(match.overs * 6 - cur.legalBalls, "ball")}${rrr ? ` · RRR ${rrr}` : ""}`
                    : "First innings in progress"
                  : "The match has not started yet — the live score will appear here once scoring begins."}
          </p>
          {match.status === "live" && !firstInningsDone && cur && cur.thisOver.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[12px] font-bold uppercase tracking-wide text-muted">This over</span>
              {cur.thisOver.map((b) => <BallChip key={b.id} label={b.label} freeHit={b.freeHit} />)}
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2.5">
            {match.status !== "completed" ? (
              <Link href={`/score?id=${match.id}`} className={btnPrimary}>
                {match.status === "live" ? <><PencilLine size={18} /> Continue scoring</> : <><Play size={18} /> Start scoring</>}
              </Link>
            ) : (
              <Link href={`/score?id=${match.id}`} className={btnGhost}><PencilLine size={17} /> Fix scorecard (undo)</Link>
            )}
            <ShareLive matchId={match.id} />
            <button onClick={copyLink} className={btnGhost}>
              {copied ? <Check size={17} className="text-good" /> : <Link2 size={17} />}
              {copied ? "Link copied" : "Copy match link"}
            </button>
          </div>
          <p className="mt-2.5 text-[12px] text-muted">
            Log in to get a public live link everyone can watch.
          </p>
        </div>
      </motion.section>

      {match.status === "completed" && (
        <ManOfMatchCard match={match} teams={data.teams} onOverride={(playerId) => {
          update((d) => {
            const m = d.matches.find((x) => x.id === match.id) as Match | undefined;
            if (m) m.manOfMatchId = playerId;
            return d;
          });
        }} />
      )}

      {match.innings.length > 0 && shown && shownInn && (
        <section className="mt-6">
          <div className="mb-4 flex gap-1 rounded-2xl border border-line bg-surface p-1.5">
            {match.innings.map((inn, i) => (
              <button key={i} onClick={() => setInnTab(i)}
                className={`relative min-h-11 flex-1 rounded-xl px-3 text-sm font-bold ${innTab === i ? "text-white" : "text-muted"}`}>
                {innTab === i && <motion.span layoutId="inn-pill" className="absolute inset-0 rounded-xl bg-brand"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">
                  {data.teams.find((t) => t.id === inn.battingTeamId)?.short} innings · {summarise(inn).runs}/{summarise(inn).wickets}
                </span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={innTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="space-y-5">
              <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
                <h2 className="border-b border-line px-4 py-3 font-extrabold">{batTeam?.name} — Batting</h2>
                <table className="w-full min-w-[520px] text-sm">
                  <thead><tr className="text-left text-[12px] uppercase tracking-wide text-muted">
                    <th className="px-4 py-2.5">Batter</th><th className="px-2 py-2.5 text-center">R</th>
                    <th className="px-2 py-2.5 text-center">B</th><th className="px-2 py-2.5 text-center">4s</th>
                    <th className="px-2 py-2.5 text-center">6s</th><th className="px-4 py-2.5 text-right">SR</th>
                  </tr></thead>
                  <tbody>
                    {shown.batting.map((b) => (
                      <tr key={b.playerId} className="border-t border-line/60">
                        <td className="px-4 py-2.5">
                          <span className="font-bold">{playerName(b.playerId)}{b.batting && !b.out ? " *" : ""}</span>
                          <span className="block text-[12px] text-muted">{b.out ? b.dismissal : b.atCrease ? "not out" : ""}</span>
                        </td>
                        <td className="score-num px-2 py-2.5 text-center font-extrabold">{b.runs}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.balls}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.fours}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.sixes}</td>
                        <td className="score-num px-4 py-2.5 text-right">{b.balls ? ((b.runs / b.balls) * 100).toFixed(1) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t border-line px-4 py-3 text-sm text-muted">
                  Extras {shown.extras.total} (wd {shown.extras.wide}, nb {shown.extras.noball}, b {shown.extras.bye}, lb {shown.extras.legbye})
                  {" · "}<b className="text-ink">Total {shown.runs}/{shown.wickets} ({shown.oversText} {shown.legalBalls === 6 ? "over" : "overs"})</b>
                </p>
                {batTeam && (() => {
                  // Playing side only — squad extras are substitutes, not yet to bat.
                  const yetToBat = batTeam.players.filter((p, i) =>
                    !p.extra && i < match.playersPerSide &&
                    !shown.batting.some((b) => b.playerId === p.id));
                  return yetToBat.length > 0 ? (
                    <p className="px-4 pb-3 text-[13px] text-muted">
                      Yet to bat: {yetToBat.map((p) => p.name).join(", ")}
                    </p>
                  ) : null;
                })()}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
                <h2 className="border-b border-line px-4 py-3 font-extrabold">{bowlTeam?.name} — Bowling</h2>
                <table className="w-full min-w-[480px] text-sm">
                  <thead><tr className="text-left text-[12px] uppercase tracking-wide text-muted">
                    <th className="px-4 py-2.5">Bowler</th><th className="px-2 py-2.5 text-center">O</th>
                    <th className="px-2 py-2.5 text-center">M</th><th className="px-2 py-2.5 text-center">R</th>
                    <th className="px-2 py-2.5 text-center">W</th><th className="px-4 py-2.5 text-right">Econ</th>
                  </tr></thead>
                  <tbody>
                    {shown.bowling.map((b) => (
                      <tr key={b.playerId} className="border-t border-line/60">
                        <td className="px-4 py-2.5 font-bold">{playerName(b.playerId)}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.overs}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.maidens}</td>
                        <td className="score-num px-2 py-2.5 text-center">{b.runs}</td>
                        <td className="score-num px-2 py-2.5 text-center font-extrabold">{b.wickets}</td>
                        <td className="score-num px-4 py-2.5 text-right">{b.economy.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {shown.fallOfWickets.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4">
                  <h2 className="mb-2 font-extrabold">Fall of wickets</h2>
                  <p className="text-sm leading-relaxed text-muted">
                    {shown.fallOfWickets.map((f) => `${f.wicket}-${f.score} (${playerName(f.batterId)}, ${f.overText} ov)`).join(" · ")}
                  </p>
                </div>
              )}

              {perOver.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4">
                  <h2 className="mb-3 font-extrabold">Runs by over</h2>
                  <div className="flex items-end gap-1.5 overflow-x-auto pb-1">
                    {perOver.map((runs, i) => (
                      <div key={i} className="flex w-8 shrink-0 flex-col items-center gap-1">
                        <span className="score-num text-[11px] font-bold">{runs}</span>
                        <motion.div initial={{ height: 0 }} animate={{ height: Math.max(4, (runs / maxOver) * 72) }}
                          transition={{ delay: i * 0.03, duration: 0.35 }}
                          className="w-full rounded-t-md bg-brand/80" />
                        <span className="text-[10px] text-muted">{i + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-line bg-surface p-4">
                <h2 className="mb-3 font-extrabold">Ball by ball</h2>
                <div className="space-y-2.5">
                  {Array.from({ length: Math.ceil(shown.legalBalls / 6) || (shownInn.balls.length ? 1 : 0) }, (_, ov) => {
                    const balls = shownInn.balls.filter((b) => b.over === ov);
                    if (!balls.length) return null;
                    return (
                      <div key={ov} className="flex flex-wrap items-center gap-1.5">
                        <span className="w-14 text-[12px] font-bold text-muted">Over {ov + 1}</span>
                        {balls.map((b) => <BallChip key={b.id} label={b.label} freeHit={b.freeHit} />)}
                        <span className="ml-1 text-[12px] text-muted">
                          {playerName(balls[0].bowlerId)} · {plural(balls.reduce((s, b) => s + b.totalRuns, 0), "run")}
                        </span>
                      </div>
                    );
                  })}
                  {shownInn.balls.length === 0 && <p className="text-sm text-muted">No balls bowled yet.</p>}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </section>
      )}
    </div>
  );
}

export default function MatchPage() {
  return <Suspense fallback={<LoadingSkeleton />}><MatchCentre /></Suspense>;
}
