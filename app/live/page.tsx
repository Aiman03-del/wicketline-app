"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { summarise } from "@/lib/engine";
import { cloudConfigured } from "@/lib/supabase";
import { fetchPublicMatch, redeemInvite, subscribePublicMatch, type PublicMatch } from "@/lib/cloud";
import { useStore } from "@/lib/store";
import { BallChip, EmptyState, LiveDot, LoadingSkeleton, TeamBadge, btnPrimary } from "@/components/ui";
import { ManOfMatchCard } from "@/components/motm";

/** Public live link: anyone can watch read-only, no login needed.
 *  Updates via Supabase Realtime, with a polling safety net. */
function Live() {
  const params = useSearchParams();
  const slug = params.get("m") ?? "";
  const invite = params.get("invite");
  const { user, reloadCloud } = useStore();
  const [pub, setPub] = useState<PublicMatch | null | undefined>(undefined);
  const [joined, setJoined] = useState("");
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    if (!slug) { setPub(null); return; }
    try { setPub(await fetchPublicMatch(slug)); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not load live match"); }
  }, [slug]);

  useEffect(() => {
    void refresh();
    if (!slug) return;
    return subscribePublicMatch(slug, () => void refresh());
  }, [slug, refresh]);

  useEffect(() => {
    if (!invite || !user || joined) return;
    redeemInvite(invite).then(async (r) => {
      if (r) { setJoined(`You joined as ${r.role}. Open the match from Home to ${r.role === "scorer" ? "score" : "watch"}.`); await reloadCloud(); }
      else setJoined("This invite link is invalid or expired.");
    }).catch((e) => setJoined(e instanceof Error ? e.message : "Invite failed"));
  }, [invite, user, joined, reloadCloud]);

  if (!cloudConfigured) return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <EmptyState title="Live link not available yet"
        hint="Live links are not available right now. Scoring still works."
        action={<Link href="/" className={btnPrimary}>Go home</Link>} />
    </div>
  );
  if (pub === undefined) return <LoadingSkeleton />;
  if (!pub) return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <EmptyState title="Live match not found"
        hint="Check the link, or ask the supervisor to share it again from the match."
        action={<Link href="/" className={btnPrimary}>Go home</Link>} />
    </div>
  );
  const { match, teams } = pub;
  const teamA = teams.find((t) => t.id === match.teamAId);
  const teamB = teams.find((t) => t.id === match.teamBId);
  const inn = match.innings[match.innings.length - 1];
  const bat = teams.find((t) => t.id === inn?.battingTeamId);
  const bowl = teams.find((t) => t.id === inn?.bowlingTeamId);
  const sum = inn ? summarise(inn, bat, bowl) : null;
  const target = match.innings.length === 2 ? summarise(match.innings[0]).runs + 1 : undefined;
  const name = (pid: string | null) =>
    teams.flatMap((t) => t.players).find((p) => p.id === pid)?.name ?? "—";

  return (
    <div className="mx-auto max-w-3xl px-4 py-3">
      {invite && !user && (
        <p className="mb-4 rounded-2xl bg-surface2 p-4 text-sm font-semibold">
          You were invited to this match. Tap Login (top right), log in, then open this link again to join.
        </p>
      )}
      {joined && <p className="mb-4 rounded-2xl bg-surface2 p-4 text-sm font-semibold">{joined}</p>}
      {err && <p className="mb-4 rounded-2xl bg-live/10 p-4 text-sm font-semibold text-live">{err}</p>}
      <div className="rounded-2xl bg-brand p-5 text-white shadow-lg">
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-white/70">
          <span>{match.name} · {match.format === "short" ? "Short pitch" : "Long pitch"} · {match.overs} overs</span>
          {match.status === "live" && <span className="flex items-center gap-1.5"><LiveDot /> Live</span>}
        </div>
        {[teamA, teamB].map((t) => {
          const i = match.innings.find((x) => x.battingTeamId === t?.id);
          const s = i?.started ? summarise(i) : null;
          return (
            <div key={t?.id} className="mt-3 flex items-center gap-3">
              <TeamBadge team={t} size={36} />
              <span className="flex-1 truncate font-extrabold">{t?.name ?? "Team"}</span>
              <span className="score-num text-2xl font-extrabold">
                {s ? `${s.runs}/${s.wickets}` : "Yet to bat"}
                {s && <span className="ml-2 text-sm font-bold text-white/70">({s.oversText} ov)</span>}
              </span>
            </div>
          );
        })}
        {match.result
          ? <p className="mt-3 font-extrabold text-[#d4af5f]">{match.result}</p>
          : target && sum
            ? <p className="mt-3 text-sm font-bold text-white/85">
                {bat?.name} need {Math.max(0, target - sum.runs)} runs to win</p>
            : match.toss && teamA && teamB
              ? <p className="mt-3 text-sm font-bold text-white/85">
                  {(match.toss.winnerId === teamA.id ? teamA : teamB).name} won the toss and chose to {match.toss.decision} first</p>
              : null}
        {pub.scorerName && match.status === "live" &&
          <p className="mt-1 text-xs font-semibold text-white/60">Scoring: {pub.scorerName}</p>}
      </div>

      {sum && inn?.started && (
        <div className="mt-4 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{bat?.name} innings</b>
            <span className="text-sm font-bold text-muted">CRR {sum.crr.toFixed(2)}</span>
          </div>
          <p className="mt-2 text-sm font-semibold">
            {name(inn.strikerId)}* · {name(inn.nonStrikerId)} · Bowling: {name(inn.currentBowlerId)}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sum.thisOver.map((b) => <BallChip key={b.id} label={b.label} freeHit={b.freeHit} />)}
            {sum.thisOver.length === 0 && <span className="text-sm text-muted">New over starting...</span>}
          </div>
          <div className="mt-4 space-y-1.5 text-sm">
            {sum.batting.map((c) => (
              <div key={c.playerId} className="flex justify-between gap-2">
                <span className="truncate font-semibold">{name(c.playerId)}{c.atCrease ? "*" : ""}
                  <span className="ml-2 font-normal text-muted">{c.out ? c.dismissal : "not out"}</span></span>
                <b className="score-num">{c.runs} ({c.balls})</b>
              </div>
            ))}
          </div>
          {sum.fallOfWickets.length > 0 && (
            <p className="mt-3 text-xs font-semibold text-muted">
              Fall of wickets: {sum.fallOfWickets.map((f) => `${f.score}/${f.wicket}`).join(" · ")}
            </p>
          )}
        </div>
      )}
      {match.status === "completed" && (
        <div className="mt-4"><ManOfMatchCard match={match} teams={teams} /></div>
      )}
      <p className="mt-4 text-center text-xs font-semibold text-muted">
        Read-only live view · updates automatically · Wicketline
      </p>
    </div>
  );
}

export default function LivePage() {
  return <Suspense fallback={<LoadingSkeleton />}><Live /></Suspense>;
}
