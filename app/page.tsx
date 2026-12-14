"use client";
import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { useStore } from "@/lib/store";
import { fadeUp, LoadingSkeleton, MatchCard, btnGhost, btnPrimary } from "@/components/ui";
import { JoinTournamentButton } from "@/components/join-code";
import { LogoMark } from "@/components/logo";

const HOME_TABS = [
  ["live", "Live now"],
  ["tournaments", "Tournaments"],
  ["upcoming", "Upcoming"],
  ["results", "Results"],
] as const;
type HomeTab = (typeof HOME_TABS)[number][0];

function HomeEmpty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center sm:py-20">
      <div className="opacity-70"><LogoMark size={72} /></div>
      <p className="mt-5 text-lg font-extrabold">{title}</p>
      <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

export default function Home() {
  const { data } = useStore();
  const [tab, setTab] = useState<HomeTab | null>(null);
  if (!data) return <LoadingSkeleton />;
  const live = data.matches.filter((m) => m.status === "live");
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = data.matches.filter((m) => m.status === "upcoming" && m.date >= today);
  const results = data.matches.filter((m) => m.status === "completed").slice().reverse();
  const defaultTab: HomeTab = live.length > 0 ? "live"
    : data.tournaments.length > 0 ? "tournaments"
    : results.length > 0 ? "results"
    : upcoming.length > 0 ? "upcoming" : "live";
  const active = tab ?? defaultTab;

  return (
    <div className="mx-auto max-w-5xl px-4">
      <motion.section {...fadeUp} className="pt-4">
        <div className="grid grid-cols-2 gap-2.5">
          <Link href="/create" className={`${btnPrimary} col-span-2 min-h-14 rounded-2xl text-base`}>Start a match</Link>
          <Link href="/create?tab=tournament" className={`${btnGhost} min-h-13 rounded-2xl`}>Create tournament</Link>
          <JoinTournamentButton className={`${btnGhost} min-h-13 rounded-2xl`} />
        </div>
      </motion.section>

      <div className="mt-5 flex gap-5 overflow-x-auto border-b border-line" role="tablist"
        aria-label="Home sections">
        {HOME_TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={active === key}
            onClick={() => setTab(key)}
            className={`relative -mb-px flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap pb-2.5 text-sm transition ${
              active === key ? "font-extrabold text-ink" : "font-semibold text-muted hover:text-ink"}`}>
            {key === "live" && live.length > 0 && (
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-live" />
            )}
            {label}
            {active === key && (
              <motion.span layoutId="home-underline"
                className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-accent"
                transition={{ type: "spring", stiffness: 420, damping: 34 }} />
            )}
          </button>
        ))}
      </div>

      <section className="py-4" role="tabpanel">
        {active === "live" && (
          live.length === 0 ? (
            <HomeEmpty title="No live matches"
              hint="Matches you start will appear here, ball by ball." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {live.map((m, i) => <MatchCard key={m.id} match={m} teams={data.teams} index={i} />)}
            </div>
          )
        )}

        {active === "tournaments" && (
          data.tournaments.length === 0 ? (
            <HomeEmpty title="No tournaments yet"
              hint="Create a tournament, or join one with a room code." />
          ) : (
            <>
              <div className="mb-3 flex items-center justify-end">
                <Link href="/tournaments" className="text-sm font-bold text-brand">View all</Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {data.tournaments.map((t, i) => {
                  const ms = data.matches.filter((m) => m.tournamentId === t.id);
                  const final = ms.find((m) => m.stage === "final" && m.status === "completed");
                  const champ = final?.winnerId ? data.teams.find((x) => x.id === final.winnerId) : undefined;
                  return (
                    <motion.div key={t.id} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.05 }}>
                      <Link href={`/tournament?id=${t.id}`}
                        className="block rounded-2xl border border-line bg-surface p-5 transition hover:border-brand/50 hover:shadow-md">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-lg font-extrabold leading-snug">{t.name}</h3>
                          <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-bold">
                            {t.format === "short" ? "SHORT PITCH" : "LONG PITCH"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-muted">
                          {t.teamIds.length} {t.teamIds.length === 1 ? "team" : "teams"} · {t.overs} {t.overs === 1 ? "over" : "overs"} · {t.playersPerSide} players a side · {t.venue}
                        </p>
                        <p className="mt-3 text-sm font-semibold text-brand">
                          {champ ? `Champion: ${champ.name}` :
                            `${ms.filter((m) => m.status === "completed").length}/${ms.length} matches played`}
                        </p>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            </>
          )
        )}

        {active === "upcoming" && (
          upcoming.length === 0 ? (
            <HomeEmpty title="No upcoming matches"
              hint="Fixtures you create will wait for you here." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {upcoming.map((m, i) => <MatchCard key={m.id} match={m} teams={data.teams} index={i} />)}
            </div>
          )
        )}

        {active === "results" && (
          results.length === 0 ? (
            <HomeEmpty title="No results yet"
              hint="Finished matches and their results will appear here." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {results.map((m, i) => <MatchCard key={m.id} match={m} teams={data.teams} index={i} />)}
            </div>
          )
        )}
      </section>
    </div>
  );
}
