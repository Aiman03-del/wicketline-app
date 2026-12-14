"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { plural, summarise } from "@/lib/engine";
import type { Match, Team } from "@/lib/types";

export const fadeUp = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
};

export function TeamBadge({ team, size = 40 }: { team?: Team; size?: number }) {
  if (!team) return null;
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: team.color, fontSize: size * 0.32 }}>
      {team.short.slice(0, 3)}
    </span>
  );
}

export function LiveDot() {
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-live" />
    </span>
  );
}

export function BallChip({ label, freeHit }: { label: string; freeHit?: boolean }) {
  const isW = label.includes("W");
  const is4 = label === "4"; const is6 = label === "6";
  const cls = isW ? "bg-live text-white" : is4 ? "bg-brand text-white"
    : is6 ? "bg-brand text-white" : "bg-surface2 text-ink border border-line";
  return (
    <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 22 }}
      title={freeHit ? "Free hit" : undefined}
      className={`score-num inline-flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 text-[13px] font-bold ${cls} ${freeHit ? "ring-2 ring-accent ring-offset-1 ring-offset-bg" : ""}`}>
      {label}
    </motion.span>
  );
}

export function ScoreFlip({ value, className = "" }: { value: string; className?: string }) {
  return (
    <span className={`score-num inline-block overflow-hidden align-bottom ${className}`}>
      <motion.span key={value} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.22, ease: "easeOut" }} className="inline-block">
        {value}
      </motion.span>
    </span>
  );
}

export function inningsLine(match: Match, teamId: string): string {
  const inn = match.innings.find((i) => i.battingTeamId === teamId);
  if (!inn || !inn.started) return "yet to bat";
  const s = summarise(inn);
  return `${s.runs}/${s.wickets} (${s.oversText} ov)`;
}

export function MatchCard({ match, teams, index = 0 }: { match: Match; teams: Team[]; index?: number }) {
  const a = teams.find((t) => t.id === match.teamAId);
  const b = teams.find((t) => t.id === match.teamBId);
  const liveInn = match.innings[match.innings.length - 1];
  const liveSummary = match.status === "live" && liveInn ? summarise(liveInn) : null;
  const target = match.innings.length === 2 ? summarise(match.innings[0]).runs + 1 : undefined;
  return (
    <motion.div {...fadeUp} transition={{ ...fadeUp.transition, delay: Math.min(index * 0.05, 0.3) }}>
      <Link href={`/match?id=${match.id}`}
        className="block rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_0_rgba(0,0,0,0.04)] transition hover:border-brand/50 hover:shadow-md">
        <div className="mb-3 flex items-center justify-between gap-2 text-[12px] font-medium text-muted">
          <span className="truncate">
            {match.stage !== "league" && match.stage !== "friendly"
              ? <span className="mr-1.5 rounded bg-accent/15 px-1.5 py-0.5 font-bold uppercase text-accent">{match.stage}</span> : null}
            {match.format === "short" ? "Short pitch" : "Long pitch"} · {plural(match.overs, "over")} · {match.venue}
          </span>
          {match.status === "live" ? (
            <span className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-live"><LiveDot /> Live</span>
          ) : (
            <span>{match.status === "completed" ? "Result" : new Date(match.date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          )}
        </div>
        {[a, b].map((team) => (
          <div key={team?.id} className="flex items-center gap-3 py-1.5">
            <TeamBadge team={team} size={34} />
            <span className={`flex-1 truncate text-[15px] ${match.winnerId === team?.id ? "font-bold" : "font-medium"}`}>
              {team?.name}
            </span>
            <span className="score-num text-[15px] font-bold">
              {match.status === "upcoming" ? "" : inningsLine(match, team!.id)}
            </span>
          </div>
        ))}
        <p className={`mt-2 text-[13px] ${match.status === "live" ? "font-semibold text-live" : "text-muted"}`}>
          {match.status === "completed" ? match.result
            : match.status === "live" && liveSummary
              ? target && match.innings.length === 2
                ? `Target ${target} · Need ${plural(Math.max(0, target - liveSummary.runs), "run")} off ${plural(match.overs * 6 - liveSummary.legalBalls, "ball")}`
                : `CRR ${liveSummary.crr}`
              : "Match not started yet"}
        </p>
      </Link>
    </motion.div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-8 text-center">
      <p className="text-lg font-bold">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10" aria-busy="true">
      <div className="h-9 w-56 animate-pulse rounded-lg bg-surface2" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-surface2" />)}
      </div>
    </div>
  );
}

export const btnPrimary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[15px] font-bold text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40";
export const btnGhost =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold transition hover:border-brand/60 active:scale-[0.98] disabled:opacity-40";
export const inputCls =
  "min-h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] text-ink placeholder:text-muted";
export const labelCls = "mb-1.5 block text-[13px] font-bold text-muted";
