"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { useStore } from "@/lib/store";
import { EmptyState, fadeUp, LoadingSkeleton, btnPrimary } from "@/components/ui";
import { JoinTournamentButton } from "@/components/join-code";

export default function Tournaments() {
  const { data } = useStore();
  if (!data) return <LoadingSkeleton />;
  return (
    <div className="mx-auto max-w-5xl px-4 py-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
          Tournaments
        </h1>
        <div className="grid w-full grid-cols-2 gap-2.5 sm:w-auto">
          <Link href="/create?tab=tournament" className={`${btnPrimary} min-h-14 px-2! text-sm whitespace-nowrap`}>Create tournament</Link>
          <JoinTournamentButton className={`${btnPrimary} min-h-14 px-2! text-sm whitespace-nowrap`} />
        </div>
      </div>
      {data.tournaments.length === 0 ? (
        <EmptyState title="No tournaments yet"
          hint="Long pitch or short pitch — pick a preset and create one in a minute, or join one with a room code." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.tournaments.map((t, i) => {
            const ms = data.matches.filter((m) => m.tournamentId === t.id);
            const final = ms.find((m) => m.stage === "final" && m.status === "completed");
            const champ = final?.winnerId ? data.teams.find((x) => x.id === final.winnerId) : undefined;
            const liveCount = ms.filter((m) => m.status === "live").length;
            return (
              <motion.div key={t.id} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.05 }}>
                <Link href={`/tournament?id=${t.id}`}
                  className="block rounded-2xl border border-line bg-surface p-5 transition hover:border-brand/50 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-extrabold leading-snug">{t.name}</h2>
                    <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-bold">
                      {t.format === "short" ? "SHORT PITCH" : "LONG PITCH"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-muted">
                    {t.teamIds.length} {t.teamIds.length === 1 ? "team" : "teams"} · {t.overs} {t.overs === 1 ? "over" : "overs"} · {t.playersPerSide} players a side
                  </p>
                  <p className="text-sm text-muted">{t.venue}</p>
                  <p className="mt-3 text-sm font-semibold">
                    {champ ? <span className="text-accent">Champion: {champ.name}</span>
                      : liveCount ? <span className="text-live">{liveCount} match live now</span>
                      : <span className="text-brand">{ms.filter((m) => m.status === "completed").length}/{ms.length} matches played</span>}
                  </p>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
