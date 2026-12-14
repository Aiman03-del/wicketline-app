"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeftRight, ChevronLeft, Undo2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  applyDelivery, ballOverlay, bowlerEligibility, matchResult, newInnings, plural, summarise,
  undoLastBall, type BallOverlay, type DeliveryInput,
} from "@/lib/engine";
import type { ExtraType, Innings, Match, Team, WicketType } from "@/lib/types";
import { uid } from "@/lib/types";
import { BallChip, EmptyState, LoadingSkeleton, ScoreFlip, TeamBadge, btnGhost, btnPrimary } from "@/components/ui";
import { ManOfMatchCard } from "@/components/motm";
import { ShareLive } from "@/components/cloud-ui";
import { claimScorer, matchAccess, releaseScorer } from "@/lib/cloud";

const WICKETS: { type: WicketType; label: string }[] = [
  { type: "bowled", label: "Bowled" }, { type: "caught", label: "Caught" },
  { type: "lbw", label: "LBW" }, { type: "runout", label: "Run out" },
  { type: "stumped", label: "Stumped" }, { type: "hitwicket", label: "Hit wicket" },
];

function Scorer() {
  const id = useSearchParams().get("id");
  const { data, update: updateRaw, mode, user } = useStore();
  const [extraMode, setExtraMode] = useState<ExtraType | null>(null);
  const [wicketOpen, setWicketOpen] = useState(false);
  const [runOutRuns, setRunOutRuns] = useState(0);
  const [runOutWho, setRunOutWho] = useState<"striker" | "nonStriker">("striker");
  const [overlay, setOverlay] = useState<(BallOverlay & { key: number }) | null>(null);
  const [undone, setUndone] = useState(false);
  const reduceMotion = useReducedMotion();
  const [error, setError] = useState<string | null>(null);
  type NameChoice = { id: string; name: string }; // id "__new" = type the name
  const [battingChoiceId, setBattingChoiceId] = useState<string | null>(null);
  const [openers, setOpeners] = useState<{
    battingTeamId: string; striker: NameChoice; nonStriker: NameChoice; bowler: NameChoice;
  } | null>(null);
  const [newBatterName, setNewBatterName] = useState("");
  const [newBowlerName, setNewBowlerName] = useState("");
  const [pendingFielder, setPendingFielder] = useState<WicketType | null>(null);
  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lock, setLock] = useState<{ claimed: boolean; holder: string } | null>(null);
  const matchIdForLock = id;
  useEffect(() => {
    if (mode !== "cloud" || !user || !matchIdForLock) { setLock(null); return; }
    const access = matchAccess(matchIdForLock);
    if (access && !access.owner && access.role !== "scorer") {
      setLock({ claimed: false, holder: "View only — you cannot change the score" }); return;
    }
    let alive = true;
    const claim = () => claimScorer(matchIdForLock, user.name)
      .then((r) => { if (alive) setLock(r); })
      .catch(() => { if (alive) setLock({ claimed: false, holder: "Could not claim scoring — check connection" }); });
    void claim();
    const beat = setInterval(claim, 20000);
    return () => { alive = false; clearInterval(beat); void releaseScorer(matchIdForLock); };
  }, [mode, user, matchIdForLock]);
  const readOnly = mode === "cloud" && lock !== null && !lock.claimed;
  const update = readOnly ? () => {} : updateRaw;
  const undoneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const match = data?.matches.find((m) => m.id === id);
  const teamA = data?.teams.find((t) => t.id === match?.teamAId);
  const teamB = data?.teams.find((t) => t.id === match?.teamBId);
  const inn: Innings | undefined = match?.innings[match.innings.length - 1];
  const batTeam = data?.teams.find((t) => t.id === inn?.battingTeamId);
  const bowlTeam = data?.teams.find((t) => t.id === inn?.bowlingTeamId);
  const summary = useMemo(() => (inn ? summarise(inn, batTeam, bowlTeam) : null), [inn, batTeam, bowlTeam]);
  const target = match && match.innings.length === 2 ? summarise(match.innings[0]).runs + 1 : undefined;

  useEffect(() => () => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    if (undoneTimer.current) clearTimeout(undoneTimer.current);
  }, []);

  if (!data) return <LoadingSkeleton />;
  if (!match || !teamA || !teamB) return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <EmptyState title="Match not found" action={<Link href="/" className={btnPrimary}>Go home</Link>} />
    </div>
  );

  const playerName = (team: Team | undefined, pid: string | null) =>
    team?.players.find((p) => p.id === pid)?.name ?? "—";

  /** Playing side vs squad extras. Extras (flagged, or beyond the playing
   *  side in older data) are substitutes only — never defaults. */
  const isExtra = (team: Team, playerId: string) => {
    const i = team.players.findIndex((p) => p.id === playerId);
    return i >= 0 && (!!team.players[i].extra || i >= match.playersPerSide);
  };
  const playingPlayers = (team: Team) => team.players.filter((p) => !isExtra(team, p.id));
  const extraPlayers = (team: Team) => team.players.filter((p) => isExtra(team, p.id));
  /** Picker label that tells duplicate names apart: "Arif · Batter · #3". */
  const playerLabel = (team: Team, playerId: string) => {
    const i = team.players.findIndex((p) => p.id === playerId);
    const p = team.players[i];
    if (!p) return "Unknown player";
    const dup = team.players.filter(
      (x) => x.name.toLowerCase() === p.name.toLowerCase()).length > 1;
    return `${p.name} · ${p.role}${dup ? ` · #${i + 1}` : ""}${isExtra(team, p.id) ? " · Extra" : ""}`;
  };

  /** Big ball announcement: auto-dismisses after 0.40s, tap dismisses now.
   *  Dot balls never reach here (ballOverlay returns null for them). */
  const showOverlay = (next: BallOverlay) => {
    setOverlay({ ...next, key: Date.now() });
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    overlayTimer.current = setTimeout(() => setOverlay(null), 400);
  };
  const dismissOverlay = () => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    setOverlay(null);
  };

  const saveMatch = (next: Match) => { if (readOnly) return; update((d) => {
    const i = d.matches.findIndex((m) => m.id === next.id);
    if (i >= 0) d.matches[i] = next;
    return d;
  }); };

  /** Find a player by id, or create them from a typed name (just-in-time). */
  const ensurePlayer = (team: Team, choice: NameChoice, role: string): string => {
    if (choice.id !== "__new" && team.players.some((p) => p.id === choice.id)) return choice.id;
    const name = choice.name.trim();
    const existing = team.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing.id;
    const player = { id: uid(), name, role };
    team.players.push(player);
    return player.id;
  };
  const choiceReady = (c: NameChoice) => c.id !== "__new" || c.name.trim().length > 0;

  const startInnings = (batting: Team, bowling: Team,
    sel: { striker: NameChoice; nonStriker: NameChoice; bowler: NameChoice }) => {
    if (!choiceReady(sel.striker) || !choiceReady(sel.nonStriker) || !choiceReady(sel.bowler)) {
      setError("Type the opening batsmen and bowler names, or pick them from the list."); return;
    }
    const sameBatter = (sel.striker.id !== "__new" && sel.striker.id === sel.nonStriker.id) ||
      (sel.striker.name.trim() !== "" &&
        sel.striker.name.trim().toLowerCase() === sel.nonStriker.name.trim().toLowerCase());
    if (sameBatter) { setError("Pick two different opening batsmen."); return; }
    update((d) => {
      const bat = d.teams.find((t) => t.id === batting.id)!;
      const bowl = d.teams.find((t) => t.id === bowling.id)!;
      const fresh = newInnings(bat.id, bowl.id);
      fresh.started = true;
      fresh.strikerId = ensurePlayer(bat, sel.striker, "Batter");
      fresh.nonStrikerId = ensurePlayer(bat, sel.nonStriker, "Batter");
      fresh.currentBowlerId = ensurePlayer(bowl, sel.bowler, "Bowler");
      const m = d.matches.find((x) => x.id === match.id)!;
      m.battingFirstId = m.battingFirstId ?? bat.id;
      m.innings = [...m.innings.filter((i) => i.started), fresh];
      m.status = "live";
      return d;
    });
    setOpeners(null); setBattingChoiceId(null); setError(null);
  };

  const deliver = (input: DeliveryInput) => {
    if (!inn) return;
    const res = applyDelivery(match, inn, input, target);
    if (res.error) { setError(res.error); return; }
    setError(null); setExtraMode(null); setWicketOpen(false); setPendingFielder(null);
    const next: Match = JSON.parse(JSON.stringify(match));
    next.innings[next.innings.length - 1] = res.innings;
    next.status = "live";
    if (next.innings.length === 2 && res.innings.completed) {
      const r = matchResult(next, data.teams);
      next.result = r.text; next.winnerId = r.winnerId; next.status = "completed";
    }
    saveMatch(next);
    const announcement = ballOverlay(match.format, input, {
      inningsCompleted: res.innings.completed,
      resultText: next.status === "completed" ? next.result : undefined,
    });
    if (announcement) showOverlay(announcement);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(res.event ? 60 : 12);
  };

  const undo = () => {
    if (!inn || inn.balls.length === 0) return;
    const first = inn.balls[0];
    const restored = undoLastBall(match, inn,
      { strikerId: first.strikerId, nonStrikerId: first.nonStrikerId, bowlerId: first.bowlerId }, target);
    const next: Match = JSON.parse(JSON.stringify(match));
    next.innings[next.innings.length - 1] = restored;
    if (next.status === "completed") { next.status = "live"; next.result = undefined; next.winnerId = undefined; next.manOfMatchId = undefined; }
    setError(null); setExtraMode(null); setWicketOpen(false);
    dismissOverlay();
    setUndone(true);
    if (undoneTimer.current) clearTimeout(undoneTimer.current);
    undoneTimer.current = setTimeout(() => setUndone(false), 900);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(20);
    saveMatch(next);
  };

  /* ---------- Setup screens ---------- */
  const needsFirstInnings = match.innings.length === 0;
  const needsSecondInnings = match.innings.length === 1 && match.innings[0].completed;
  if (needsFirstInnings || needsSecondInnings) {
    const batting = needsSecondInnings
      ? data.teams.find((t) => t.id === match.innings[0].bowlingTeamId)!
      : (data.teams.find((t) => t.id === (match.battingFirstId ?? battingChoiceId)) ?? teamA);
    const bowling = batting.id === teamA.id ? teamB : teamA;
    const fallback = (team: Team, index: number): NameChoice => {
      const playing = playingPlayers(team);
      return playing[index] ? { id: playing[index].id, name: "" } : { id: "__new", name: "" };
    };
    const sel = openers && openers.battingTeamId === batting.id ? openers : {
      battingTeamId: batting.id,
      striker: fallback(batting, 0),
      nonStriker: fallback(batting, 1),
      // Default opening bowler: last of the PLAYING side, never an extra.
      bowler: fallback(bowling, Math.max(0, playingPlayers(bowling).length - 1)),
    };
    const setChoice = (key: "striker" | "nonStriker" | "bowler", choice: NameChoice) =>
      setOpeners({ ...sel, [key]: choice });
    // Pick from the squad if names were set up beforehand; otherwise type
    // the name now — a quick start never needs full squad setup.
    const nameField = (label: string, team: Team, choice: NameChoice,
      key: "striker" | "nonStriker" | "bowler", placeholder: string,
      excludeId?: string) => (
      <div>
        <span className="mb-1.5 block text-[13px] font-bold text-muted">{label}</span>
        {playingPlayers(team).length > 0 && (
          <select value={choice.id} aria-label={label}
            onChange={(e) => setChoice(key, { id: e.target.value, name: choice.name })}
            className="min-h-14 w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold">
            {playingPlayers(team).filter((pl) => pl.id !== excludeId).map((pl) => <option key={pl.id} value={pl.id}>{playerLabel(team, pl.id)}</option>)}
            <option value="__new">Type a new name…</option>
          </select>
        )}
        {(playingPlayers(team).length === 0 || choice.id === "__new") && (
          <input value={choice.name} aria-label={label} placeholder={placeholder}
            onChange={(e) => setChoice(key, { id: "__new", name: e.target.value })}
            className="min-h-14 w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold" />
        )}
      </div>
    );
    return (
      <div className="mx-auto max-w-2xl px-4 py-3">
        <Link href={`/match?id=${match.id}`} className="mb-4 inline-flex items-center gap-1 text-sm font-bold text-muted">
          <ChevronLeft size={16} /> Match centre
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {needsFirstInnings ? "Start match" : "Start second innings"}
        </h1>
        <p className="mt-2 text-muted">
          {match.format === "short" ? "Short pitch" : "Long pitch"} · {match.overs} overs ·{" "}
          {match.playersPerSide} players a side (all out at {match.playersPerSide - 1} wickets)
        </p>
        {needsSecondInnings && (() => {
          const first = summarise(match.innings[0]);
          const firstTeam = data.teams.find((t) => t.id === match.innings[0].battingTeamId);
          return (
            <div className="mt-4 rounded-2xl border-2 border-brand/40 bg-surface p-5 text-center">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-accent">Innings complete</p>
              <p className="mt-1.5 text-xl font-extrabold">
                {firstTeam?.name} {first.runs}/{first.wickets} ({first.oversText} {first.legalBalls === 6 ? "over" : "overs"})
              </p>
              <p className="mt-1 text-muted">
                Target <b className="text-ink">{first.runs + 1}</b> — {batting.name} needs{" "}
                {plural(first.runs + 1, "run")} off {plural(match.overs, "over")} to win.
              </p>
            </div>
          );
        })()}
        {needsFirstInnings && match.toss && (
          <p className="mt-4 rounded-2xl bg-brand/5 px-4 py-3.5 font-bold">
            {(match.toss.winnerId === teamA.id ? teamA : teamB).name} won the toss and chose to{" "}
            {match.toss.decision === "bat" ? "bat" : "bowl"} first — {batting.name} will bat.
          </p>
        )}
        {needsFirstInnings && !match.toss && (
          <>
            <p className="mt-4 text-[13px] font-bold text-muted">Who bats first?</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {[teamA, teamB].map((team) => (
                <button key={team.id}
                  onClick={() => { setBattingChoiceId(team.id); setOpeners(null); setError(null); }}
                  className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 font-extrabold transition active:scale-[0.98] ${
                    batting.id === team.id ? "border-brand bg-brand/5" : "border-line bg-surface"}`}>
                  <TeamBadge team={team} size={40} />{team.name}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="mt-5 space-y-4">
          {nameField("Opening batsman — striker (faces the first ball)", batting, sel.striker, "striker",
            "Opening batsman name", sel.nonStriker.id !== "__new" ? sel.nonStriker.id : undefined)}
          {nameField("Opening batsman — non-striker", batting, sel.nonStriker, "nonStriker",
            "Opening batsman name", sel.striker.id !== "__new" ? sel.striker.id : undefined)}
          <p className="-mt-2 text-[13px] text-muted">
            The striker you pick is hidden from the non-striker list, so the same batter cannot be picked twice.
          </p>
          {nameField("Bowler for the first over", bowling, sel.bowler, "bowler", "Bowler name")}
        </div>
        {error && <p className="mt-4 rounded-xl bg-live/10 px-4 py-3 text-sm font-bold text-live">{error}</p>}
        <button onClick={() => startInnings(batting, bowling, sel)}
          className={`${btnPrimary} mt-6 min-h-14 w-full text-lg`}>
          Start innings
        </button>
        {needsSecondInnings && inn && inn.balls.length > 0 && (
          <button onClick={undo}
            className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-brand/50 bg-surface text-base font-extrabold text-brand transition active:scale-[0.98]">
            <Undo2 size={19} /> Undo last ball of first innings
          </button>
        )}
        <p className="mt-3 text-center text-[13px] text-muted">
          {match.format === "short"
            ? "Short pitch: no free hit after a no-ball, and hitting a six means the batter is out."
            : "Long pitch: international rules, with a free hit after a no-ball."}
        </p>
      </div>
    );
  }

  if (!inn || !summary || !batTeam || !bowlTeam) return <LoadingSkeleton />;
  const outIds = new Set(summary.batting.filter((b) => b.out).map((b) => b.playerId));
  const availableBatters = playingPlayers(batTeam).filter(
    (p) => !outIds.has(p.id) && p.id !== inn.strikerId && p.id !== inn.nonStrikerId);
  const substituteBatters = extraPlayers(batTeam).filter(
    (p) => !outIds.has(p.id) && p.id !== inn.strikerId && p.id !== inn.nonStrikerId);
  const strikerCard = summary.batting.find((b) => b.playerId === inn.strikerId);
  const nonStrikerCard = summary.batting.find((b) => b.playerId === inn.nonStrikerId);
  const bowlerCard = summary.bowling.find((b) => b.playerId === inn.currentBowlerId);
  const displayBowlerCard = bowlerCard ??
    summary.bowling.find((b) => b.playerId === inn.previousBowlerId);
  const ballsLeft = match.overs * 6 - summary.legalBalls;
  const scoringLocked = inn.completed || !!inn.awaitingBatter || inn.awaitingBowler;

  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <div className="mb-3 flex items-center justify-between">
        <Link href={`/match?id=${match.id}`} className="inline-flex items-center gap-1 text-sm font-bold text-muted">
          <ChevronLeft size={16} /> Match centre
        </Link>
        <span className="flex items-center gap-2">
          <ShareLive matchId={match.id} />
          <span className="rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-bold">
            {match.format === "short" ? "SHORT PITCH" : "LONG PITCH"} · {match.overs} OVERS
          </span>
        </span>
      </div>
      {readOnly && (
        <p className="mb-3 rounded-2xl bg-live/10 p-3.5 text-sm font-bold text-live">
          {lock?.holder}. Scoring is locked to one scorer at a time — this screen is read-only.
        </p>
      )}

      {/* Big ball announcement — every ball except a dot, gone in 0.40s */}
      <AnimatePresence>
        {overlay && (
          <motion.button key={overlay.key} type="button" aria-label={`${overlay.title}${overlay.subtitle ? `. ${overlay.subtitle}` : ""}. Tap to dismiss`}
            onClick={dismissOverlay}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.05 }}
            className={`fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center px-6 text-center backdrop-blur-[1px] ${
              overlay.kind === "wicket" || overlay.kind === "sixout" ? "bg-live/85" : "bg-[#2b0a10]/80"}`}>
            {!reduceMotion && (
              <>
                <motion.span aria-hidden
                  initial={{ scale: 0.55, opacity: 0.55 }} animate={{ scale: 1.5, opacity: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className="pointer-events-none absolute h-72 w-72 rounded-full border-2 border-[#d4af5f]/80" />
                <motion.span aria-hidden
                  initial={{ scale: 0.35, opacity: 0.4 }} animate={{ scale: 1.15, opacity: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut", delay: 0.02 }}
                  className="pointer-events-none absolute h-72 w-72 rounded-full border border-[#d4af5f]/50" />
              </>
            )}
            <span className="relative mb-2 text-[12px] font-extrabold uppercase tracking-[0.3em] text-[#d4af5f]">
              {overlay.kind === "four" ? "Boundary"
                : overlay.kind === "six" ? "Maximum"
                : overlay.kind === "wicket" || overlay.kind === "sixout" ? "Wicket"
                : overlay.kind === "noball" ? "No ball"
                : overlay.kind === "wide" ? "Wide ball"
                : overlay.kind === "runs" ? (overlay.title === "1 RUN" ? "One run" : "Runs")
                : "Wicketline"}
            </span>
            <motion.span
              initial={reduceMotion ? { opacity: 0 } : { scale: 0.6, y: 10, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={reduceMotion ? { duration: 0.01 }
                : { type: "spring", stiffness: 700, damping: 26 }}
              className={`score-num relative text-7xl font-extrabold uppercase leading-none tracking-tight sm:text-8xl ${
                overlay.kind === "four" || overlay.kind === "six" ? "text-[#f2c14e]" : "text-[#fff7e8]"}`}>
              {overlay.title}
            </motion.span>
            {overlay.subtitle && (
              <motion.span
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0.01 : 0.06 }}
                className="relative mt-3 max-w-md text-base font-bold text-[#fff7e8]">
                {overlay.subtitle}
              </motion.span>
            )}
            <span aria-hidden className="relative mt-6 h-1.5 w-24 rounded-full bg-[#d4af5f]" />
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {undone && (
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm font-extrabold text-bg shadow-lg">
            Undone
          </motion.p>
        )}
      </AnimatePresence>

      {/* Score header */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center gap-3">
          <TeamBadge team={batTeam} size={44} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-extrabold">{batTeam.name}</p>
            <p className="text-sm text-muted">
              {target ? `Target ${target} · Need ${plural(Math.max(0, target - summary.runs), "run")} off ${plural(ballsLeft, "ball")}`
                : `CRR ${summary.crr}`}
            </p>
          </div>
          <p className="text-right">
            <ScoreFlip value={`${summary.runs}/${summary.wickets}`} className="text-4xl font-extrabold" />
            <span className="score-num block text-sm font-semibold text-muted">({summary.oversText}/{match.overs} overs)</span>
          </p>
        </div>
        <div className="mt-3 space-y-1 border-t border-line pt-2.5 text-[15px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-extrabold">{playerName(batTeam, inn.strikerId)} *</span>
            <span className="score-num shrink-0 font-extrabold">{strikerCard ? `${strikerCard.runs} (${strikerCard.balls})` : "0 (0)"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-medium">{playerName(batTeam, inn.nonStrikerId)}</span>
            <span className="score-num shrink-0 font-bold">{nonStrikerCard ? `${nonStrikerCard.runs} (${nonStrikerCard.balls})` : "0 (0)"}</span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
            <span className="min-w-0 truncate text-sm text-muted">
              {inn.currentBowlerId
                ? playerName(bowlTeam, inn.currentBowlerId)
                : inn.previousBowlerId
                  ? `Last over: ${playerName(bowlTeam, inn.previousBowlerId)}`
                  : playerName(bowlTeam, inn.currentBowlerId)}
              {displayBowlerCard && displayBowlerCard.maidens > 0 && (
                <span className="ml-2 rounded-full bg-good/15 px-2 py-0.5 text-[11px] font-extrabold text-good">
                  {plural(displayBowlerCard.maidens, "maiden")}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="score-num whitespace-nowrap text-sm font-extrabold">
                {displayBowlerCard ? `${displayBowlerCard.overs}-${displayBowlerCard.maidens}-${displayBowlerCard.runs}-${displayBowlerCard.wickets}` : "0.0-0-0-0"}
              </span>
              {inn.currentBowlerId && (
                <span className="whitespace-nowrap rounded-full bg-surface2 px-2 py-0.5 text-[11px] font-extrabold text-brand">
                  up to {plural(Math.max(0, bowlerEligibility(inn, inn.currentBowlerId, match.quota).remaining - 1), "over")} left after this
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-extrabold uppercase tracking-wide text-muted">This over</span>
          {summary.thisOver.map((b) => <BallChip key={b.id} label={b.label} freeHit={b.freeHit} />)}
          {inn.nextFreeHit && (
            <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-extrabold uppercase text-white">Free hit</span>
          )}
        </div>
      </section>

      {!inn.completed && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button onClick={undo} disabled={inn.balls.length === 0} aria-label="Undo last ball"
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-brand/50 bg-surface text-base font-extrabold text-brand transition hover:border-brand active:scale-[0.98] disabled:opacity-40">
            <Undo2 size={19} /> Undo last ball
            {inn.balls.length > 0 && (
              <span className="score-num rounded-full bg-surface2 px-2 py-0.5 text-[12px] font-extrabold">
                {inn.balls[inn.balls.length - 1].label}
              </span>
            )}
          </button>
          <button type="button" aria-label="Swap striker"
            disabled={!inn.strikerId || !inn.nonStrikerId}
            onClick={() => {
              const next: Match = JSON.parse(JSON.stringify(match));
              const ni = next.innings[next.innings.length - 1];
              [ni.strikerId, ni.nonStrikerId] = [ni.nonStrikerId, ni.strikerId];
              saveMatch(next);
            }}
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-brand/50 bg-surface text-base font-extrabold text-brand transition hover:border-brand active:scale-[0.98] disabled:opacity-40">
            <ArrowLeftRight size={19} /> Swap striker
          </button>
        </div>
      )}

      {error && <p className="mt-3 rounded-xl bg-live/10 px-4 py-3 text-sm font-bold text-live">{error}</p>}

      {/* Next-batter picker */}
      {inn.awaitingBatter && !inn.completed && (
        <section className="mt-4 rounded-2xl border-2 border-brand/40 bg-surface p-4">
          <h2 className="mb-3 text-lg font-extrabold">Who is the next batter?</h2>
          <div className="grid gap-2">
            {availableBatters.map((p) => (
              <button key={p.id} onClick={() => {
                const next: Match = JSON.parse(JSON.stringify(match));
                const ni = next.innings[next.innings.length - 1];
                if (ni.awaitingBatter === "striker") ni.strikerId = p.id; else ni.nonStrikerId = p.id;
                ni.awaitingBatter = null; saveMatch(next);
              }}
                className="flex min-h-14 items-center justify-between rounded-xl border border-line bg-bg px-4 text-left font-bold transition hover:border-brand active:scale-[0.99]">
                {playerLabel(batTeam, p.id)}
              </button>
            ))}
            {substituteBatters.length > 0 && (
              <>
                <p className="pt-1 text-[12px] font-extrabold uppercase tracking-wide text-muted">
                  Substitutes (extra players)
                </p>
                {substituteBatters.map((p) => (
                  <button key={p.id} onClick={() => {
                    const next: Match = JSON.parse(JSON.stringify(match));
                    const ni = next.innings[next.innings.length - 1];
                    if (ni.awaitingBatter === "striker") ni.strikerId = p.id; else ni.nonStrikerId = p.id;
                    ni.awaitingBatter = null; saveMatch(next);
                  }}
                    className="flex min-h-14 items-center justify-between rounded-xl border border-dashed border-line bg-bg px-4 text-left font-bold transition hover:border-brand active:scale-[0.99]">
                    {playerLabel(batTeam, p.id)}
                  </button>
                ))}
              </>
            )}
            {availableBatters.length === 0 && substituteBatters.length === 0 &&
              summary.batting.length >= match.playersPerSide &&
              <p className="text-muted">No batters left.</p>}
          </div>
          {summary.batting.length < match.playersPerSide && (
            <form className="mt-3 flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              const name = newBatterName.trim();
              if (!name) return;
              const clash = batTeam.players.find(
                (p) => p.name.toLowerCase() === name.toLowerCase() &&
                  (outIds.has(p.id) || p.id === inn.strikerId || p.id === inn.nonStrikerId));
              if (clash) {
                setError(outIds.has(clash.id)
                  ? `${clash.name} is already out — pick another batter.`
                  : `${clash.name} is already batting — pick another batter.`);
                return;
              }
              setError(null);
              update((d) => {
                const team = d.teams.find((t) => t.id === batTeam.id)!;
                const pid = ensurePlayer(team, { id: "__new", name }, "Batter");
                const m = d.matches.find((x) => x.id === match.id)!;
                const ni = m.innings[m.innings.length - 1];
                if (ni.awaitingBatter === "striker") ni.strikerId = pid; else ni.nonStrikerId = pid;
                ni.awaitingBatter = null;
                return d;
              });
              setNewBatterName("");
            }}>
              <input value={newBatterName} onChange={(e) => setNewBatterName(e.target.value)}
                aria-label="New batsman name" placeholder="New batsman name"
                className="min-h-14 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3.5 text-base font-semibold" />
              <button type="submit" disabled={!newBatterName.trim()}
                className={`${btnPrimary} min-h-14 shrink-0 px-5 disabled:opacity-40`}>
                Add batter
              </button>
            </form>
          )}
        </section>
      )}

      {/* Next-bowler picker with quota */}
      {inn.awaitingBowler && !inn.completed && !inn.awaitingBatter && (
        <section className="mt-4 rounded-2xl border-2 border-brand/40 bg-surface p-4">
          <h2 className="mb-1 text-lg font-extrabold">Who bowls the next over?</h2>
          <p className="mb-3 text-[13px] text-muted">The bowler who bowled the previous over and bowlers out of quota are not shown.</p>
          <div className="grid gap-2">
            {[...playingPlayers(bowlTeam), ...extraPlayers(bowlTeam)]
              .filter((p) => bowlerEligibility(inn, p.id, match.quota).ok)
              .map((p) => {
              const e = bowlerEligibility(inn, p.id, match.quota);
              const card = summary.bowling.find((b) => b.playerId === p.id);
              return (
                <button key={p.id} onClick={() => {
                  const next: Match = JSON.parse(JSON.stringify(match));
                  const ni = next.innings[next.innings.length - 1];
                  ni.currentBowlerId = p.id; ni.awaitingBowler = false; saveMatch(next);
                }}
                  className={`flex min-h-14 items-center justify-between gap-3 rounded-xl border bg-bg px-4 text-left font-bold transition hover:border-brand active:scale-[0.99] ${
                    isExtra(bowlTeam, p.id) ? "border-dashed border-line" : "border-line"}`}>
                  <span>{playerLabel(bowlTeam, p.id)}
                    {card && <span className="score-num block text-[12px] font-medium text-muted">
                      {card.overs}-{card.maidens}-{card.runs}-{card.wickets}
                      {card.maidens > 0 ? ` · ${plural(card.maidens, "maiden")}` : ""}</span>}
                  </span>
                  <span className="shrink-0 text-right text-[12px] font-bold text-good">
                    up to {plural(e.remaining, "over")} left
                    {e.bowled >= match.quota.normalMax && match.quota.exceedCount > 0 &&
                      <span className="block font-semibold text-muted">extra-over slot</span>}
                  </span>
                </button>
              );
            })}
            {bowlTeam.players.every((p) => !bowlerEligibility(inn, p.id, match.quota).ok) && (
              <p className="rounded-xl bg-surface2 px-4 py-3 text-sm font-semibold text-muted">
                No squad bowler can bowl this over (previous over / quota) — add another bowler below.
              </p>
            )}
          </div>
          {(summary.bowling.length < match.playersPerSide ||
            bowlTeam.players.every((p) => !bowlerEligibility(inn, p.id, match.quota).ok)) && (
            <form className="mt-3 flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              const name = newBowlerName.trim();
              if (!name) return;
              const clash = bowlTeam.players.find(
                (p) => p.name.toLowerCase() === name.toLowerCase() &&
                  !bowlerEligibility(inn, p.id, match.quota).ok);
              if (clash) {
                setError(clash.id === inn.previousBowlerId
                  ? `${clash.name} bowled the previous over — pick another bowler.`
                  : `${clash.name} has finished their quota — pick another bowler.`);
                return;
              }
              setError(null);
              update((d) => {
                const team = d.teams.find((t) => t.id === bowlTeam.id)!;
                const pid = ensurePlayer(team, { id: "__new", name }, "Bowler");
                const m = d.matches.find((x) => x.id === match.id)!;
                const ni = m.innings[m.innings.length - 1];
                ni.currentBowlerId = pid; ni.awaitingBowler = false;
                return d;
              });
              setNewBowlerName("");
            }}>
              <input value={newBowlerName} onChange={(e) => setNewBowlerName(e.target.value)}
                aria-label="New bowler name" placeholder="New bowler name"
                className="min-h-14 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3.5 text-base font-semibold" />
              <button type="submit" disabled={!newBowlerName.trim()}
                className={`${btnPrimary} min-h-14 shrink-0 px-5 disabled:opacity-40`}>
                Add bowler
              </button>
            </form>
          )}
        </section>
      )}

      {inn.completed && (
        <section className="mt-4 rounded-2xl border border-line bg-surface p-4 text-center">
          <h2 className="text-xl font-extrabold">
            {match.status === "completed" ? match.result : "Innings complete"}
          </h2>
          <p className="mt-1 text-muted">{batTeam.name} {summary.runs}/{summary.wickets} ({summary.oversText} overs)</p>
          {match.status === "completed" && (
            <ManOfMatchCard autoOpen match={match} teams={data.teams} onOverride={(playerId) => {
              const next: Match = JSON.parse(JSON.stringify(match));
              next.manOfMatchId = playerId;
              saveMatch(next);
            }} />
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <Link href={`/match?id=${match.id}`} className={btnPrimary}>View full scorecard</Link>
            <button onClick={undo} className={btnGhost}><Undo2 size={17} /> Undo last ball</button>
          </div>
        </section>
      )}

      {/* Scoring pad */}
      {!inn.completed && (
        <section className={`mt-4 ${scoringLocked ? "pointer-events-none opacity-40" : ""}`}
          aria-disabled={scoringLocked}>
          {inn.nextFreeHit && !extraMode && (
            <p className="mb-2 rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-extrabold uppercase tracking-wide text-white">
              Free hit — only a run out is possible
            </p>
          )}
          {extraMode && (
            <p className="mb-2 rounded-xl bg-accent/15 px-4 py-2.5 text-center text-sm font-extrabold text-accent">
              {extraMode === "wide" ? "Wide" : extraMode === "noball" ? "No ball" : extraMode === "bye" ? "Bye" : "Leg bye"}
              {" "}— now tap the number of runs
            </p>
          )}
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-extrabold">Tap to score</span>
            <span className="text-[12px] font-semibold text-muted">
              {match.format === "short" ? "Short pitch · 6 = out" : "Long pitch"}{inn.nextFreeHit ? " · Free hit" : ""}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {[0, 1, 2, 3].map((runs) => (
              <button key={runs}
                onClick={() => deliver({ runs, extraType: extraMode ?? undefined })}
                className="score-num flex min-h-16 items-center justify-center rounded-2xl border-2 border-line bg-surface text-3xl font-extrabold text-brand transition hover:border-brand/60 active:scale-95">
                {runs}
              </button>
            ))}
            {[4, 6].map((runs) => (
              <button key={runs}
                onClick={() => deliver({ runs, extraType: extraMode ?? undefined })}
                className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-brand text-white transition active:scale-95">
                <span className="score-num text-3xl font-extrabold">{runs}</span>
                {runs === 6 && match.format === "short" && !extraMode && (
                  <span className="text-[10px] font-extrabold uppercase">6 = OUT!</span>
                )}
              </button>
            ))}
            {([["wide", "WD"], ["noball", "NB"]] as [ExtraType, string][]).map(([type, label]) => (
              <button key={type}
                onClick={() => setExtraMode(extraMode === type ? null : type)}
                className={`min-h-16 rounded-2xl border-2 text-xl font-extrabold transition active:scale-95 ${
                  extraMode === type ? "border-accent bg-accent text-white" : "border-line bg-surface text-brand hover:border-accent/70"}`}>
                {label}
              </button>
            ))}
          </div>
          <button onClick={() => setWicketOpen(true)} disabled={!!extraMode}
            className="mt-2 min-h-14 w-full rounded-2xl bg-live text-2xl font-extrabold uppercase tracking-wide text-white transition active:scale-[0.98] disabled:opacity-40">
            Wicket
          </button>
          <div className="mt-2.5 grid grid-cols-3 gap-2.5">
            {([["bye", "Bye"], ["legbye", "Leg bye"]] as [ExtraType, string][]).map(([type, label]) => (
              <button key={type}
                onClick={() => setExtraMode(extraMode === type ? null : type)}
                className={`min-h-12 rounded-xl border-2 text-sm font-extrabold transition active:scale-95 ${
                  extraMode === type ? "border-accent bg-accent text-white" : "border-line bg-surface hover:border-accent/70"}`}>
                {label}
              </button>
            ))}
            <button onClick={() => deliver({ runs: 5, extraType: extraMode ?? undefined })}
              className={`${btnGhost} score-num min-h-12 font-extrabold`}>5 runs</button>
          </div>
        </section>
      )}

      {/* Wicket sheet */}
      <AnimatePresence>
        {wicketOpen && (
          <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.01 } }}
            onClick={() => { setWicketOpen(false); setPendingFielder(null); }}>
            <motion.div role="dialog" aria-label="How was the batter out"
              initial={{ y: 60 }} animate={{ y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.01 } }}
              transition={{ type: "spring", stiffness: 340, damping: 32 }}
              className="max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-4 sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-extrabold">How was the batter out?</h2>
                <button onClick={() => setWicketOpen(false)} aria-label="Close"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2"><X size={18} /></button>
              </div>
              {inn.nextFreeHit && (
                <p className="mb-3 rounded-xl bg-accent/15 px-3 py-2 text-sm font-bold text-accent">
                  Free hit in play — only a run out is possible.
                </p>
              )}
              {pendingFielder ? (
                <div>
                  <p className="text-sm font-bold">
                    {pendingFielder === "caught" ? "Who took the catch?" : pendingFielder === "stumped" ? "Who did the stumping?" : "Who did the run out?"}
                    <span className="block text-[13px] font-semibold text-muted">Optional — tap a name for award points, or skip. Scoring never waits.</span>
                  </p>
                  <button onClick={() => deliver(pendingFielder === "runout"
                      ? { runs: runOutRuns, wicketType: "runout", outBatter: runOutWho }
                      : { runs: 0, wicketType: pendingFielder })}
                    className="mt-3 min-h-14 w-full rounded-xl bg-live text-lg font-extrabold text-white active:scale-[0.98]">
                    Skip — no fielder
                  </button>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {bowlTeam.players.map((pl) => (
                      <button key={pl.id}
                        onClick={() => deliver(pendingFielder === "runout"
                          ? { runs: runOutRuns, wicketType: "runout", outBatter: runOutWho, fielderId: pl.id, fielder: playerName(bowlTeam, pl.id) }
                          : { runs: 0, wicketType: pendingFielder, fielderId: pl.id, fielder: playerName(bowlTeam, pl.id) })}
                        className="min-h-12 rounded-full border-2 border-line bg-bg px-4 text-sm font-bold transition hover:border-live active:scale-95">
                        {playerLabel(bowlTeam, pl.id)}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => setPendingFielder(null)} className="mt-3 min-h-11 text-sm font-bold text-muted">Back</button>
                </div>
              ) : (<>
              <div className="grid grid-cols-2 gap-2.5">
                {WICKETS.filter((w) => w.type !== "runout").map(({ type, label }) => (
                  <button key={type} disabled={inn.nextFreeHit}
                    onClick={() => (type === "caught" || type === "stumped")
                      ? setPendingFielder(type)
                      : deliver({ runs: 0, wicketType: type })}
                    className="min-h-14 rounded-xl border-2 border-line bg-bg font-extrabold transition hover:border-live active:scale-95 disabled:opacity-40">
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-4 rounded-2xl bg-surface2 p-4">
                <p className="font-extrabold">Run out</p>
                <p className="mt-2 text-[13px] font-bold text-muted">Who is out?</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(["striker", "nonStriker"] as const).map((who) => (
                    <button key={who} onClick={() => setRunOutWho(who)}
                      className={`min-h-12 truncate rounded-xl border-2 px-2 text-sm font-bold ${
                        runOutWho === who ? "border-live bg-live/5" : "border-line bg-surface"}`}>
                      {playerName(batTeam, who === "striker" ? inn.strikerId : inn.nonStrikerId)}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[13px] font-bold text-muted">How many runs were completed before the run out?</p>
                <div className="mt-1.5 grid grid-cols-4 gap-2">
                  {[0, 1, 2, 3].map((r) => (
                    <button key={r} onClick={() => setRunOutRuns(r)}
                      className={`score-num min-h-12 rounded-xl border-2 text-lg font-extrabold ${
                        runOutRuns === r ? "border-live bg-live/5" : "border-line bg-surface"}`}>{r}</button>
                  ))}
                </div>
                <button onClick={() => setPendingFielder("runout")}
                  className="mt-3 min-h-13 w-full rounded-xl bg-live py-3.5 font-extrabold text-white active:scale-[0.98]">
                  Run out
                </button>
              </div>
              </>)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ScorePage() {
  return <Suspense fallback={<LoadingSkeleton />}><Scorer /></Suspense>;
}
