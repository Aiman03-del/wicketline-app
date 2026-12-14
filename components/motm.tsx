"use client";
import { useEffect, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { manOfTheMatch } from "@/lib/awards";
import type { Match, Team } from "@/lib/types";

/** Man of the Match card: automatic points winner with breakdown and
 *  runners-up; the supervisor can override the choice. */
export function ManOfMatchCard({ match, teams, onOverride, autoOpen = false }: {
  match: Match;
  teams: Team[];
  /** store the supervisor's pick (player id), or undefined for automatic */
  onOverride?: (playerId: string | undefined) => void;
  /** open the award modal once when the match has just ended (scorer) */
  autoOpen?: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  useEffect(() => {
    if (!autoOpen) return;
    const key = `wl-motm-seen-${match.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* private mode: still show once per mount */ }
    setModalOpen(true);
  }, [autoOpen, match.id]);
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModalOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);
  const [howOpen, setHowOpen] = useState(false);
  const motm = manOfTheMatch(match, teams);
  if (!motm) return null;
  const { winner, automatic, runnersUp, candidates, overridden } = motm;
  const squadPlayers = teams
    .filter((t) => t.id === match.teamAId || t.id === match.teamBId)
    .flatMap((t) => t.players.map((p) => ({ ...p, teamName: t.name })));

  return (
    <section className="mt-4 rounded-2xl border-2 border-accent/60 bg-surface p-5 text-left">
      <p className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.14em] text-accent">
        Man of the Match
      </p>
      <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight">{winner.name}</h2>
      <p className="text-sm font-semibold text-muted">
        {winner.teamName}{winner.figures ? ` · ${winner.figures}` : ""}
      </p>
      <p className="score-num mt-2 text-lg font-extrabold text-brand">
        {winner.points} points
        {overridden && (
          <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 align-middle text-[11px] font-extrabold uppercase text-accent">
            Supervisor&apos;s choice
          </span>
        )}
      </p>
      <button type="button" onClick={() => setModalOpen(true)}
        className="mt-3 min-h-11 rounded-xl bg-brand px-4 text-sm font-extrabold text-white active:scale-[0.98]">
        View award
      </button>
      {overridden && (
        <p className="mt-1 text-[13px] text-muted">
          By points it was {automatic.name} ({automatic.points} points) — the supervisor chose {winner.name}.
        </p>
      )}

      {winner.breakdown.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {winner.breakdown.map((line, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3">
              <span className="text-muted">{line.label}</span>
              <span className={`score-num shrink-0 font-extrabold ${line.points < 0 ? "text-live" : ""}`}>
                {line.points > 0 ? `+${line.points}` : line.points}
              </span>
            </li>
          ))}
        </ul>
      )}

      {runnersUp.length > 0 && (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
          <span className="font-extrabold text-ink">Runners-up: </span>
          {runnersUp.map((c, i) => (
            <span key={c.playerId}>
              {i > 0 && " · "}{candidates.findIndex((x) => x.playerId === c.playerId) + 1}. {c.name} ({c.teamName}, {c.points} pts)
            </span>
          ))}
        </p>
      )}

      <button type="button" onClick={() => setHowOpen(!howOpen)} aria-expanded={howOpen}
        className="mt-3 flex min-h-11 items-center gap-1 text-sm font-bold text-brand">
        How is this decided?
        <ChevronDown size={16} className={`transition ${howOpen ? "rotate-180" : ""}`} />
      </button>
      {howOpen && (
        <div className="rounded-2xl bg-surface2 p-4 text-[13px] leading-relaxed text-muted">
          <p><b className="text-ink">Batting:</b> 1 point per run, four +1, six +2 (long pitch only — on short
            pitch a six is out: no runs, no bonus, −5 points). 30+ runs +10, 50+ runs +20 (highest tier only).
            Not out +10. Strike rate over 150 +10, under 100 −5 (after facing 10 balls).</p>
          <p className="mt-1.5"><b className="text-ink">Bowling:</b> wicket 20 points, maiden over 10,
            economy under 6 +10, over 10 −5 (after bowling 1 over).</p>
          <p className="mt-1.5"><b className="text-ink">Fielding:</b> catch, run out or stumping 10 points each
            (only when the fielder is selected — skipping the fielder in the wicket sheet means no fielding points, scoring is never blocked). <b className="text-ink">Winning team</b> player +10.</p>
          <p className="mt-1.5">Ties go to the winning-team player, then batting + bowling points.
            The supervisor can change the winner below.</p>
        </div>
      )}

      {!onOverride ? null : !changing ? (
        <button type="button" onClick={() => setChanging(true)}
          className="mt-2 flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand">
          Change Man of the Match
        </button>
      ) : (
        <div className="mt-3 border-t border-line pt-3">
          <p className="mb-2 text-sm font-extrabold">Supervisor: pick the Man of the Match</p>
          <div className="grid gap-2">
            {candidates.map((c) => (
              <button key={c.playerId} type="button"
                onClick={() => { onOverride?.(c.playerId === automatic.playerId ? undefined : c.playerId); setChanging(false); }}
                className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5 text-left text-sm font-bold transition active:scale-[0.99] ${
                  c.playerId === winner.playerId ? "border-accent bg-accent/10" : "border-line bg-bg"}`}>
                <span className="min-w-0 truncate">{c.name}
                  <span className="block truncate text-[12px] font-medium text-muted">{c.teamName} · {c.figures}</span>
                </span>
                <span className="score-num shrink-0 font-extrabold">{c.points} pts</span>
              </button>
            ))}
            {squadPlayers.filter((p) => !candidates.some((c) => c.playerId === p.id)).map((p) => (
              <button key={p.id} type="button"
                onClick={() => { onOverride?.(p.id); setChanging(false); }}
                className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5 text-left text-sm font-bold transition active:scale-[0.99] ${
                  p.id === winner.playerId ? "border-accent bg-accent/10" : "border-line bg-bg"}`}>
                <span className="min-w-0 truncate">{p.name}
                  <span className="block truncate text-[12px] font-medium text-muted">{p.teamName}</span>
                </span>
                <span className="score-num shrink-0 font-extrabold">0 pts</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setChanging(false)}
            className="mt-2 min-h-11 text-sm font-bold text-muted">Cancel</button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
          onClick={() => setModalOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Man of the Match"
            className="max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto rounded-t-2xl bg-[#5b1220] p-6 text-center text-[#f3e9d7] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button type="button" aria-label="Close" onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X size={18} /></button>
            </div>
            <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#d4af5f]">Man of the Match</p>
            <h2 className="mt-2 text-5xl font-extrabold leading-[1.05] tracking-tight">{winner.name}</h2>
            <p className="mt-2 text-sm font-semibold text-[#e8d5bd]">
              {winner.teamName}{match.result ? ` · ${match.result}` : ""}
              {overridden ? " · Supervisor's choice" : ""}
            </p>
            <div className="mx-auto mt-4 h-0.5 w-14 bg-[#b08d3c]" />
            <div className="mt-5 grid grid-cols-3 divide-x divide-white/15">
              <div><p className="score-num text-3xl font-extrabold">{winner.balls > 0 ? `${winner.runs}${winner.notOut ? "*" : ""}` : "—"}</p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#d8c3a5]">{winner.balls > 0 ? `${winner.balls} balls` : "Did not bat"}</p></div>
              <div><p className="score-num text-3xl font-extrabold">{winner.wickets > 0 || winner.oversText !== "0.0" ? `${winner.wickets}/${winner.runsConceded}` : "—"}</p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#d8c3a5]">{winner.oversText !== "0.0" ? `${winner.oversText} overs` : "Did not bowl"}</p></div>
              <div><p className="score-num text-3xl font-extrabold">{winner.catches + winner.runOuts + winner.stumpings}</p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#d8c3a5]">
                  {winner.catches > 0 ? (winner.catches === 1 ? "Catch" : "Catches") : "Fielding"}</p></div>
            </div>
            <ul className="mt-6 space-y-0 text-left text-sm">
              {winner.battingPoints !== 0 && (
                <li className="flex justify-between border-b border-white/10 py-2"><span>Batting</span><span className="score-num font-extrabold">{winner.battingPoints}</span></li>)}
              {winner.bowlingPoints !== 0 && (
                <li className="flex justify-between border-b border-white/10 py-2"><span>Bowling</span><span className="score-num font-extrabold">{winner.bowlingPoints}</span></li>)}
              {winner.fieldingPoints !== 0 && (
                <li className="flex justify-between border-b border-white/10 py-2">
                  <span>Fielding{winner.catches > 0 ? ` (${winner.catches} ${winner.catches === 1 ? "catch" : "catches"})` : ""}{winner.runOuts > 0 ? ` (${winner.runOuts} run out)` : ""}{winner.stumpings > 0 ? ` (${winner.stumpings} stumping)` : ""}</span>
                  <span className="score-num font-extrabold">{winner.fieldingPoints}</span></li>)}
              {winner.winningTeam && (
                <li className="flex justify-between border-b border-white/10 py-2"><span>Winning team</span><span className="score-num font-extrabold">10</span></li>)}
            </ul>
            <p className="mt-4 text-sm text-[#e8d5bd]">
              <span className="score-num text-xl font-extrabold text-[#d4af5f]">{winner.points}</span> points
              {runnersUp[0] ? <> · next best {runnersUp[0].points}</> : null}
            </p>
            <button type="button" onClick={() => setModalOpen(false)}
              className="mt-5 min-h-13 w-full rounded-xl bg-[#f3e9d7] py-3.5 font-extrabold text-[#5b1220] active:scale-[0.98]">
              View scorecard
            </button>
            <button type="button" onClick={() => setModalOpen(false)}
              className="mt-2.5 min-h-12 w-full rounded-xl border border-white/30 font-extrabold active:scale-[0.98]">
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
