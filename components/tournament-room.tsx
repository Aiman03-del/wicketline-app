"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useStore } from "@/lib/store";
import { findTournamentByCode, joinTournament, type PublicTournament } from "@/lib/cloud";
import { deviceId } from "@/lib/join-code";
import { pointsTable, plural, quotaSummary } from "@/lib/engine";
import { EmptyState, fadeUp, inningsLine, LoadingSkeleton, TeamBadge, btnPrimary } from "./ui";
import { CopyableCode, MembersList } from "./join-code";
import { LoginModal } from "./cloud-ui";

const slugFor = (id: string) => id.toLowerCase().replace(/[^a-z0-9-]/g, "");

/** Public tournament room reached by join code. Viewing needs no account;
 *  joining requires login. */
export function TournamentRoom({ code }: { code: string }) {
  const { user, data } = useStore();
  const [room, setRoom] = useState<PublicTournament | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [joinedName, setJoinedName] = useState("");
  const [busy, setBusy] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const found = await findTournamentByCode(code);
      if (!found) { setState("notfound"); return; }
      setRoom(found); setState("ready");
      try {
        const saved = localStorage.getItem(`wicketline:joined:${found.tournament.id}`);
        if (saved) { setJoinedName(saved); setName(saved); }
      } catch { /* private mode */ }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load this tournament");
      setState("error");
    }
  }, [code]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (user?.name && !name) setName(user.name); }, [user, name]);

  if (state === "loading") return <LoadingSkeleton />;
  if (state === "notfound") return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <EmptyState title="No tournament found for this code"
        hint={`Code ${code} does not match any tournament. Check the code with the organizer and try again — codes look like WL-7K4P9Q.`}
        action={<Link href="/tournaments" className={btnPrimary}>Try another code</Link>} />
    </div>
  );
  if (state === "error" || !room) return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <EmptyState title="Could not load this tournament" hint={err}
        action={<button onClick={() => { setState("loading"); void load(); }} className={btnPrimary}>Try again</button>} />
    </div>
  );

  const t = room.tournament;
  const teamName = (tid: string) => room.teams.find((x) => x.id === tid);
  const table = pointsTable(room.matches, t.teamIds);
  const final = room.matches.find((m) => m.stage === "final");
  const champion = final?.status === "completed" && final.winnerId ? teamName(final.winnerId) : undefined;
  const mine = data?.tournaments.some((x) => x.id === t.id);

  const join = async () => {
    if (!user) { setLoginOpen(true); return; }
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length < 2) { setErr("Enter your name first."); return; }
    setBusy(true); setErr("");
    try {
      const res = await joinTournament(code, clean, deviceId());
      if (!res) throw new Error("Join failed. Try again.");
      setJoinedName(res.displayName);
      try { localStorage.setItem(`wicketline:joined:${t.id}`, res.displayName); } catch { /* ignore */ }
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Join failed. Try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <motion.div {...fadeUp}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-accent">
            Tournament room
          </p>
          <CopyableCode code={code} />
        </div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight md:text-4xl">{t.name}</h1>
        <p className="mt-1.5 text-muted">
          {t.format === "short" ? "Short pitch" : "Long pitch"} · {plural(t.overs, "over")} ·{" "}
          {t.playersPerSide} players a side · {t.venue} · Bowling: {quotaSummary(t.format, t.overs, t.quota)}
        </p>
        {champion && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-accent/15 px-4 py-2.5 font-extrabold text-accent">
            Champion: {champion.name}
          </p>
        )}
        {mine && (
          <p className="mt-4">
            <Link href={`/tournament?id=${t.id}`} className={btnPrimary}>Open my tournament</Link>
          </p>
        )}
      </motion.div>

      <div className="mt-6 rounded-2xl border border-brand/25 bg-brand/[0.04] p-5">
        <h2 className="flex items-center gap-2 font-extrabold">
          {joinedName ? `You are in, ${joinedName}` : "Join this tournament"}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {joinedName
            ? "You joined this room with the code. Fixtures, points table and live scores are below."
            : user ? "Type your name and join the room."
            : "You can watch this tournament without an account. Log in to join it."}
        </p>
        {!user ? (
          <button onClick={() => setLoginOpen(true)}
            className={`${btnPrimary} mt-3 min-h-14 w-full text-base sm:w-auto sm:px-7`}>
            Log in to join
          </button>
        ) : (
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <input value={name} aria-label="Your name"
            onChange={(e) => { setName(e.target.value); setErr(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") void join(); }}
            placeholder="Your name" autoComplete="name" maxLength={40}
            className="min-h-14 flex-1 rounded-2xl border border-line bg-surface px-4 text-lg font-bold placeholder:font-semibold placeholder:text-muted/60" />
          <button onClick={() => void join()} disabled={busy}
            className={`${btnPrimary} min-h-14 px-7 text-base disabled:opacity-50`}>
            {busy ? "Joining..." : joinedName ? "Update name" : "Join"}
          </button>
        </div>
        )}
        {loginOpen && (
          <LoginModal title="Log in to join"
            message="Joining a tournament needs an account. Log in with Google or email, then tap Join."
            onClose={() => setLoginOpen(false)}
            onDone={() => setLoginOpen(false)} />
        )}
        {err && <p className="mt-2 text-sm font-bold text-live">{err}</p>}
        <h3 className="mb-2 mt-5 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-muted">
          Joined players ({room.members.length})
        </h3>
        <MembersList members={room.members} />
      </div>

      <h2 className="mb-3 mt-8 text-xl font-extrabold">Fixtures</h2>
      {room.matches.length === 0
        ? <EmptyState title="No matches yet" hint="The organizer has not added fixtures yet. Check back soon." />
        : (
          <div className="grid gap-4 sm:grid-cols-2">
            {room.matches.map((m) => {
              const a = teamName(m.teamAId); const b = teamName(m.teamBId);
              return (
                <Link key={m.id} href={`/live?m=${slugFor(m.id)}`}
                  className="block rounded-2xl border border-line bg-surface p-4 transition hover:border-brand/50 hover:shadow-md">
                  <p className="mb-2 text-[12px] font-bold uppercase tracking-wide text-muted">
                    {m.name} · {m.status === "live" ? <span className="text-live">Live now</span> : m.status}
                  </p>
                  {[a, b].map((team) => (
                    <div key={team?.id} className="flex items-center gap-2.5 py-1">
                      <TeamBadge team={team} size={28} />
                      <span className={`flex-1 truncate text-sm ${m.winnerId === team?.id ? "font-extrabold" : "font-medium"}`}>
                        {team?.name ?? "Team"}
                      </span>
                      <span className="score-num text-sm font-bold">
                        {m.status === "upcoming" ? "" : inningsLine(m, team!.id)}
                      </span>
                    </div>
                  ))}
                  {m.result && <p className="mt-1.5 text-[13px] text-muted">{m.result}</p>}
                </Link>
              );
            })}
          </div>
        )}

      <h2 className="mb-3 mt-8 text-xl font-extrabold">Points table</h2>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="w-full text-[12px] sm:text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-muted">
              <th className="px-3 py-3">#</th><th className="px-1 py-3">Team</th>
              <th className="px-1 py-3 text-center">P</th><th className="px-1 py-3 text-center">W</th>
              <th className="px-1 py-3 text-center">L</th><th className="px-1 py-3 text-center">Pts</th>
              <th className="px-3 py-3 text-right">NRR</th>
            </tr>
          </thead>
          <tbody>
            {table.map((row, i) => (
              <tr key={row.teamId} className="border-b border-line/60 last:border-0">
                <td className="px-3 py-3 font-bold text-muted">{i + 1}</td>
                <td className="px-1 py-3">
                  <span className="flex items-center gap-1.5 font-bold">
                    <TeamBadge team={teamName(row.teamId)} size={24} />
                    <span className="truncate">{teamName(row.teamId)?.name}</span>
                  </span>
                </td>
                <td className="score-num px-1 py-3 text-center">{row.played}</td>
                <td className="score-num px-1 py-3 text-center">{row.won}</td>
                <td className="score-num px-1 py-3 text-center">{row.lost}</td>
                <td className="score-num px-1 py-3 text-center font-extrabold">{row.points}</td>
                <td className="score-num px-3 py-3 text-right font-semibold">
                  {row.nrr >= 0 ? "+" : ""}{row.nrr.toFixed(3)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mb-3 mt-8 text-xl font-extrabold">Teams</h2>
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
    </div>
  );
}
