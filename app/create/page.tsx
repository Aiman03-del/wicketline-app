"use client";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useStore } from "@/lib/store";
import {
  clampOvers, formatLabel, MAX_OVERS, overPresets, parseCustomOvers,
  patternOptions, plural, quotaFor, quotaSummary, squadNames, suggestedShortQuota, tossBattingFirst, validateQuota,
} from "@/lib/engine";
import type { Format, Match, Quota, Team, Tournament, TournamentType } from "@/lib/types";
import { TOURNAMENT_TYPES, initialFixtures } from "@/lib/formats";
import { uid } from "@/lib/types";
import { inputCls, labelCls, LoadingSkeleton, btnGhost, btnPrimary } from "@/components/ui";

const COLORS = ["#14532d", "#7c2d12", "#1e3a5f", "#713f12", "#581c87", "#831843", "#0f766e", "#374151"];

const suggestQuota = suggestedShortQuota;

function FormatPicker({ value, onChange }: { value: Format; onChange: (f: Format) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {([
        ["short", "Short pitch", "Six = out · no free hit · bowling pattern"],
        ["long", "Long pitch", "International rules · free hit"],
      ] as [Format, string, string][]).map(([f, title, desc]) => (
        <button key={f} type="button" onClick={() => onChange(f)}
          className={`min-h-14 rounded-2xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
            value === f ? "border-brand bg-brand/10 shadow-[inset_0_0_0_1px_var(--brand)]" : "border-line bg-surface"}`}>
          <span className="block text-base font-extrabold">{title}</span>
          <span className="mt-1 block text-[13px] leading-snug text-muted">{desc}</span>
        </button>
      ))}
    </div>
  );
}

function OversPicker({ format, value, custom, error, onPreset, onCustom }: {
  format: Format; value: number; custom: string; error: string | null;
  onPreset: (n: number) => void; onCustom: (text: string) => void;
}) {
  const customActive = custom !== "" && !error;
  return (
    <div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {overPresets(format).map((o) => (
          <button key={o} type="button" onClick={() => onPreset(o)}
            className={`score-num min-h-11 w-full rounded-xl border-2 px-1 text-base font-extrabold transition active:scale-95 ${
              !customActive && value === o ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>
            {o}
          </button>
        ))}
        <label className={`col-span-2 flex items-center rounded-xl border-2 bg-surface px-3 sm:col-span-1 ${
          error ? "border-live" : customActive ? "border-brand" : "border-line"}`}>
          <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
            aria-label="Custom overs" placeholder="Custom" value={custom}
            onChange={(e) => onCustom(e.target.value)}
            className="score-num min-h-11 w-full min-w-0 bg-transparent text-base font-extrabold outline-none placeholder:text-[13px] placeholder:font-bold placeholder:text-muted" />
        </label>
      </div>
      {error
        ? <p className="mt-2 text-sm font-bold text-live">{error}</p>
        : <p className="wl-hide-short mt-2 text-[13px] font-semibold text-muted">
            {formatLabel(format)}: maximum {MAX_OVERS[format]} overs
          </p>}
    </div>
  );
}

function Stepper({ label, value, onChange, min = 0, max = 20 }: {
  label: string; value: number; onChange: (n: number) => void; min?: number; max?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2">
      <span className="text-sm font-bold">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" aria-label={`${label} decrease`} onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface2 text-lg font-extrabold active:scale-95">−</button>
        <span className="score-num w-8 text-center text-lg font-extrabold">{value}</span>
        <button type="button" aria-label={`${label} increase`} onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface2 text-lg font-extrabold active:scale-95">+</button>
      </span>
    </div>
  );
}

function QuotaFields({ format, overs, quota, pps, error, onChange }: {
  format: Format; overs: number; quota: Quota; pps: number; error: string | null;
  onChange: (q: Quota) => void;
}) {
  const options = useMemo(() => patternOptions(overs), [overs]);
  const [advanced, setAdvanced] = useState(false);
  // Selected card is derived from the current quota, so going Back/Next in
  // the wizard keeps the chosen pattern highlighted. The recommended
  // pattern is preselected because the parent sets it when overs change.
  const selected = options.find((o) =>
    o.quota.normalMax === quota.normalMax &&
    o.quota.exceedCount === quota.exceedCount &&
    o.quota.exceedMax === quota.exceedMax)?.pattern.join("-") ?? null;

  if (format === "long")
    return (
      <p className="rounded-xl bg-surface2 px-4 py-3 text-sm font-semibold">
        Bowling pattern is automatic: each bowler up to {plural(quotaFor("long", overs).normalMax, "over")}.
        No bowler bowls two overs in a row.
      </p>
    );
  return (
    <div className="space-y-2.5">
      <div className="grid gap-2.5">
        {options.map((opt) => {
          const key = opt.pattern.join("-");
          const active = selected === key;
          return (
            <button key={key} type="button" aria-pressed={active}
              onClick={() => onChange(opt.quota)}
              className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 px-4 py-2 text-left transition active:scale-[0.99] ${
                active ? "border-brand bg-brand/10 shadow-[inset_0_0_0_1px_var(--brand)]" : "border-line bg-surface hover:border-brand/50"}`}>
              <span>
                <span className="score-num block text-2xl font-extrabold tracking-wide text-brand">
                  {opt.pattern.join("-")}
                </span>
                <span className="mt-0.5 block text-[13px] font-medium text-muted">{opt.description}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                opt.recommended ? "bg-brand text-white" : "bg-surface2 text-muted"}`}>
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}
        className="flex min-h-9 w-full items-center justify-center gap-1 text-sm font-bold text-muted transition hover:text-brand">
        Advanced / Custom pattern {advanced ? "▲" : "▼"}
      </button>
      {advanced && (
        <div className="space-y-2">
          <Stepper label="Normal max per bowler (overs)" value={quota.normalMax} min={1} max={overs}
            onChange={(n) => { onChange({ ...quota, normalMax: n, exceedMax: Math.max(quota.exceedMax, n) }); }} />
          <Stepper label="Bowlers allowed to exceed it" value={quota.exceedCount} min={0} max={pps}
            onChange={(n) => { onChange({ ...quota, exceedCount: n }); }} />
          <Stepper label="They may bowl up to (overs)" value={quota.exceedMax} min={1} max={overs}
            onChange={(n) => { onChange({ ...quota, exceedMax: n }); }} />
          {error
            ? <p role="alert" className="rounded-xl bg-live/10 px-3.5 py-2.5 text-[13px] font-bold text-live">{error}</p>
            : <p className="text-[13px] font-semibold text-brand">{quotaSummary("short", overs, quota)}</p>}
        </div>
      )}
      {error && !advanced && (
        <p role="alert" className="rounded-xl bg-live/10 px-3.5 py-2.5 text-[13px] font-bold text-live">{error}</p>
      )}
      <p className="wl-hide-short text-[12px] leading-relaxed text-muted">
        These numbers are maximums, not a fixed order — bowlers can bowl fewer,
        and you can use extra bowlers for 1 over each. The pattern locks once the match starts.
      </p>
    </div>
  );
}

function PlayersPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div>
      <span className={labelCls}>Players per side</span>
      <div className="grid grid-cols-7 gap-2">
        {[5, 6, 7, 8, 9, 10, 11].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)}
            className={`score-num min-h-11 w-full rounded-xl border-2 px-1 text-base font-extrabold transition active:scale-95 ${
              value === n ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>
            {n}
          </button>
        ))}
      </div>
      <p className="wl-hide-short mt-2 text-[13px] font-semibold text-muted">
        All out at {value - 1} wickets. Short pitch is usually 9 a side, but it varies by place.
      </p>
    </div>
  );
}

/** Step shell: progress indicator, heading, content, Back / Next footer.
 *  These are STEPS (Step 1 of 3), never pages. */
function StepShell({ step, total, heading, onBack, onNext, nextLabel = "Next",
  nextDisabled, compact, children }: {
  step: number; total: number; heading: string;
  onBack?: () => void; onNext?: () => void; nextLabel?: string;
  nextDisabled?: boolean; compact?: boolean; children: ReactNode;
}) {
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [step]);
  return (
    <div ref={topRef} className={compact ? "scroll-mt-[4.5rem]" : "scroll-mt-24"}>
      <div className="flex items-center justify-between gap-3">
        <p className="shrink-0 text-[13px] font-extrabold uppercase tracking-wide text-muted">
          Step {step} of {total}
        </p>
        <div className="flex flex-1 gap-1.5" aria-hidden>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${
              i < step ? "bg-brand" : "bg-line"}`} />
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>
          <h2 className={compact
            ? "mb-2 mt-2 text-lg font-extrabold tracking-tight"
            : "mb-2.5 mt-2.5 text-xl font-extrabold tracking-tight"}>{heading}</h2>
          <div className="space-y-2">{children}</div>
        </motion.div>
      </AnimatePresence>
      <div className={`${compact ? "mt-3" : "mt-6"} sticky bottom-0 z-10 -mx-1 flex gap-3 bg-bg/95 px-1 py-2 backdrop-blur`}>
        {onBack && (
          <button type="button" onClick={onBack}
            className={`${compact ? "min-h-12" : "min-h-14"} flex-1 rounded-2xl border-2 border-line bg-surface text-base font-extrabold transition active:scale-[0.98]`}>
            Back
          </button>
        )}
        {onNext && (
          <button type="button" onClick={onNext} disabled={nextDisabled}
            className={`${btnPrimary} ${compact ? "min-h-12" : "min-h-14"} flex-[2] text-lg disabled:cursor-not-allowed disabled:opacity-40`}>
            {nextLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return <h3 className="mb-1.5 text-[15px] font-extrabold tracking-tight">{children}</h3>;
}

/** Step 1, all on one screen: format, overs, bowling pattern, players. */
function SetupBlock({ format, overs, custom, error, quota, quotaError, pps,
  onFormat, onPreset, onCustom, onQuota, onPps, part = "main" }: {
  format: Format; overs: number; custom: string; error: string | null;
  quota: Quota; quotaError: string | null; pps: number;
  onFormat: (f: Format) => void; onPreset: (n: number) => void;
  onCustom: (text: string) => void; onQuota: (q: Quota) => void;
  onPps: (n: number) => void; part?: "main" | "bowling";
}) {
  if (part === "bowling") return (
    <section>
      <p className="mb-2 text-sm font-semibold text-muted">How the {plural(overs, "over")} are shared between bowlers.</p>
      <QuotaFields format={format} overs={overs} quota={quota} pps={pps} error={quotaError} onChange={onQuota} />
    </section>
  );
  return (
    <>
      <section>
        <SectionHeading>Which format?</SectionHeading>
        <FormatPicker value={format} onChange={onFormat} />
      </section>
      <section>
        <SectionHeading>How many overs?</SectionHeading>
        <OversPicker format={format} value={overs} custom={custom} error={error}
          onPreset={onPreset} onCustom={onCustom} />
      </section>
      <section>
        <PlayersPicker value={pps} onChange={onPps} />
      </section>
    </>
  );
}

/** Step 2 team block: team name + player name list, skippable. */
function TeamSquadEditor({ title, fallbackName, name, onName, names, onNames,
  pps, skipped, onSkip, extras, onExtras }: {
  title: string; fallbackName: string; name: string; onName: (v: string) => void;
  names: string[]; onNames: (v: string[]) => void; pps: number;
  skipped: boolean; onSkip: (v: boolean) => void;
  extras: string[]; onExtras: (v: string[]) => void;
}) {
  const [extrasOpen, setExtrasOpen] = useState(false);
  const filled = names.slice(0, pps).map((n) => n.trim().toLowerCase()).filter(Boolean);
  const hasDuplicates = new Set(filled).size !== filled.length;
  return (
    <section className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-extrabold tracking-tight">{title}</h3>
      </div>
      <label className="mt-2 block">
        <span className="mb-1 block text-[12px] font-bold text-muted">{title} name</span>
        <input value={name} onChange={(e) => onName(e.target.value)} aria-label={`${title} name`}
          autoComplete="off" enterKeyHint="next"
          placeholder={`e.g. Para XI — leave blank for ${fallbackName}`}
          className="min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-[15px] font-semibold text-ink placeholder:text-muted" />
      </label>
      {name.trim() && (
        <p className="mt-1 text-[12px] font-bold text-brand">
          ✓ {name.trim()} — this name will show in the match.
        </p>
      )}
      {skipped ? (
        <div className="mt-2 rounded-2xl bg-surface2 px-4 py-3">
          <p className="text-sm font-bold">
            Player list skipped — players will be Player 1, Player 2 … Player {pps}.
          </p>
          <button type="button" onClick={() => onSkip(false)}
            className="mt-1.5 min-h-11 text-sm font-extrabold text-brand underline underline-offset-2">
            Add player names instead
          </button>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {Array.from({ length: pps }, (_, i) => (
            <label key={i} className="flex items-center gap-1.5">
              <span className="score-num w-4 shrink-0 text-center text-[11px] font-extrabold text-muted">
                {i + 1}
              </span>
              <input value={names[i] ?? ""} aria-label={`${title} player ${i + 1} name`}
                placeholder={`Player ${i + 1}`}
                onChange={(e) => {
                  const next = [...names];
                  next[i] = e.target.value;
                  onNames(next);
                }}
                className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[13px] font-semibold placeholder:text-muted" />
            </label>
          ))}
          <p className="col-span-2 text-[11px] font-semibold leading-tight text-muted">
            Blank rows become Player 1, Player 2 … automatically.
            {hasDuplicates && <span className="font-bold text-live"> Two players share a name — pickers will number them so you can tell them apart.</span>}
          </p>
        </div>
      )}
      {/* Extra/squad players beyond the playing side: hidden by default. */}
      <div className="mt-2 border-t border-line pt-1">
        <button type="button" aria-expanded={extrasOpen}
          onClick={() => setExtrasOpen(!extrasOpen)}
          className="flex min-h-9 w-full items-center justify-between text-[13px] font-extrabold text-muted transition hover:text-brand">
          <span>Extra players{extras.filter((n) => n.trim()).length
            ? ` (${extras.filter((n) => n.trim()).length})` : ""}</span>
          <span aria-hidden>{extrasOpen ? "▲" : "▼"}</span>
        </button>
        {extrasOpen && (
          <div className="space-y-2 pb-1">
            <div className="grid grid-cols-2 gap-2">
              {extras.map((extra, i) => (
                <label key={i} className="flex items-center gap-1.5">
                  <span className="score-num w-5 shrink-0 text-center text-[12px] font-extrabold text-muted">
                    {pps + i + 1}
                  </span>
                  <input value={extra} aria-label={`${title} extra player ${i + 1} name`}
                    placeholder={`Extra ${i + 1}`}
                    onChange={(e) => {
                      const next = [...extras];
                      next[i] = e.target.value;
                      onExtras(next);
                    }}
                    className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[13px] font-semibold placeholder:text-muted" />
                </label>
              ))}
            </div>
            <button type="button" onClick={() => onExtras([...extras, ""])}
              className="flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-dashed border-brand/50 text-sm font-extrabold text-brand transition active:scale-[0.98]">
              + Add extra player
            </button>
            <p className="text-[12px] font-semibold text-muted">
              Named extras can come in as substitutes in the scoring pickers.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function makeTeam(name: string, color: string, playerNames: string[] = [],
  playingCount = playerNames.length): Team {
  const short = name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "TM";
  const id = uid();
  return {
    id, name, short, color,
    players: playerNames.map((playerName, i) => ({
      id: `${id}-p${i + 1}`, name: playerName,
      role: i < 5 ? "Batter" : i === 5 ? "Wicket-keeper" : i < 8 ? "All-rounder" : "Bowler",
      // Names after the playing side are squad extras (substitutes only).
      ...(i >= playingCount ? { extra: true } : {}),
    })),
  };
}

const TABS = [["match", "Quick match"], ["tournament", "Tournament"], ["team", "Team"], ["player", "Player"]] as const;

function CreateInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { data, update } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>(
    TABS.some(([k]) => k === params.get("tab"))
      ? (params.get("tab") as (typeof TABS)[number][0]) : "match");
  const [format, setFormat] = useState<Format>("short");
  const [overs, setOversState] = useState(8);
  // Custom overs field starts EMPTY (placeholder only) — typing 7 means 7.
  const [customOvers, setCustomOvers] = useState("");
  const [lastPreset, setLastPreset] = useState(8);
  const [pps, setPps] = useState(9);
  const [quota, setQuota] = useState<Quota>(suggestQuota(8));
  const [teamAId, setTeamAId] = useState(""); const [teamBId, setTeamBId] = useState("");
  const [newA, setNewA] = useState(""); const [newB, setNewB] = useState("");
  const [venue, setVenue] = useState("");
  const [tName, setTName] = useState("");
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [tournTeamName, setTournTeamName] = useState("");
  const [autoFixtures, setAutoFixtures] = useState(true);
  const [tournType, setTournType] = useState<TournamentType>("league-knockout");
  const [teamName, setTeamName] = useState(""); const [teamColor, setTeamColor] = useState(COLORS[0]);
  const [playersText, setPlayersText] = useState("");
  const [playerTeamId, setPlayerTeamId] = useState(""); const [playerName, setPlayerName] = useState("");
  const [playerRole, setPlayerRole] = useState("Batter");
  const [msg, setMsg] = useState<string | null>(null);
  const [matchStep, setMatchStep] = useState(1);
  const [tournStep, setTournStep] = useState(1);
  // Step 2 squads: names given beforehand, or skipped -> Player 1, 2, 3...
  const [namesA, setNamesA] = useState<string[]>(Array(11).fill(""));
  const [namesB, setNamesB] = useState<string[]>(Array(11).fill(""));
  const [skipA, setSkipA] = useState(false);
  const [skipB, setSkipB] = useState(false);
  const [squadTab, setSquadTab] = useState<"A" | "B">("A");
  const [extrasA, setExtrasA] = useState<string[]>([]);
  const [extrasB, setExtrasB] = useState<string[]>([]);
  // Step 3 toss
  const [tossWinner, setTossWinner] = useState<"A" | "B" | null>(null);
  const [tossDecision, setTossDecision] = useState<"bat" | "bowl" | null>(null);
  const tournamentId = params.get("tournament") ?? undefined;

  const customParsed = parseCustomOvers(format, customOvers);
  const oversError = customParsed.status === "error" ? customParsed.error : null;

  const applyOvers = (n: number, f: Format = format) => {
    setOversState(n);
    if (f === "short") setQuota(suggestQuota(n));
  };
  const pickPreset = (n: number) => {
    setLastPreset(n); setCustomOvers(""); applyOvers(n);
  };
  const changeCustomOvers = (raw: string) => {
    const text = raw.replace(/\D/g, "").slice(0, 2); // digits only
    const parsed = parseCustomOvers(format, text);
    if (parsed.status === "empty") { setCustomOvers(""); applyOvers(lastPreset); return; }
    if (parsed.status === "ok") {
      setCustomOvers(String(parsed.overs)); // normalises "07" to "7"
      applyOvers(parsed.overs);
      return;
    }
    setCustomOvers(text); // keep what they typed; error shows, create is blocked
  };
  const changeFormat = (f: Format) => {
    setFormat(f);
    // A custom value that is valid in the new format applies; otherwise clamp
    // the current selection to the new cap (e.g. 50 long -> 20 short).
    const parsed = parseCustomOvers(f, customOvers);
    const nextOvers = parsed.status === "ok" ? parsed.overs : clampOvers(f, overs);
    if (customOvers && parsed.status === "error" && parsed.error.includes("maximum"))
      setCustomOvers(String(nextOvers));
    if (!customOvers) setLastPreset(clampOvers(f, lastPreset));
    applyOvers(nextOvers, f);
    setPps(f === "short" ? 9 : 11);
  };
  const effectiveQuota = format === "long" ? quotaFor("long", overs) : quota;
  const quotaError = format === "short" && !oversError
    ? validateQuota(overs, quota, pps) : null;

  const tournament = useMemo(
    () => data?.tournaments.find((t) => t.id === tournamentId), [data, tournamentId]);

  if (!data) return <LoadingSkeleton />;

  const resolveTeam = (existingId: string, newName: string, color: string,
    draft: typeof data, fallbackName: string): Team | null => {
    if (existingId) return draft.teams.find((t) => t.id === existingId) ?? null;
    const team = makeTeam(newName.trim() || fallbackName, color);
    draft.teams.push(team);
    return team;
  };

  /** Match inside a tournament: rules come from the tournament. */
  const createTournamentMatch = () => {
    let matchId = "";
    update((d) => {
      const a = resolveTeam(teamAId, newA, COLORS[0], d, "Team A");
      const b = resolveTeam(teamBId, newB, COLORS[1], d, "Team B");
      if (!a || !b || a.id === b.id || !tournament) return d;
      const match: Match = {
        id: uid(), tournamentId,
        name: `${a.name} vs ${b.name}`,
        format: tournament.format, overs: tournament.overs,
        playersPerSide: tournament.playersPerSide, quota: tournament.quota,
        teamAId: a.id, teamBId: b.id,
        venue: venue.trim() || tournament.venue || "Local ground",
        date: new Date().toISOString().slice(0, 10), status: "upcoming",
        stage: "league", innings: [],
      };
      matchId = match.id;
      d.matches.push(match);
      const t = d.tournaments.find((x) => x.id === tournamentId);
      if (t) for (const tm of [a, b]) if (!t.teamIds.includes(tm.id)) t.teamIds.push(tm.id);
      return d;
    });
    if (matchId) router.push(`/score?id=${matchId}`);
    else setMsg("Pick two different teams.");
  };

  /** Quick match: Step 1 setup, Step 2 squads (skippable), Step 3 toss. */
  const createQuickMatch = () => {
    if (oversError) { setMsg(oversError); return; }
    if (quotaError) { setMsg(quotaError); return; }
    if (!tossWinner || !tossDecision) { setMsg("Choose the toss winner and bat or bowl."); return; }
    let matchId = "";
    update((d) => {
      const a = makeTeam(newA.trim() || "Team A", COLORS[0],
        [...squadNames(skipA ? [] : namesA, pps),
         ...extrasA.map((n) => n.trim()).filter(Boolean)], pps);
      const b = makeTeam(newB.trim() || "Team B", COLORS[1],
        [...squadNames(skipB ? [] : namesB, pps),
         ...extrasB.map((n) => n.trim()).filter(Boolean)], pps);
      d.teams.push(a, b);
      const winnerId = tossWinner === "A" ? a.id : b.id;
      const match: Match = {
        id: uid(), name: `${a.name} vs ${b.name}`,
        format, overs, playersPerSide: pps, quota: effectiveQuota,
        teamAId: a.id, teamBId: b.id,
        venue: venue.trim() || "Local ground",
        date: new Date().toISOString().slice(0, 10), status: "upcoming",
        stage: "friendly", innings: [],
        toss: { winnerId, decision: tossDecision },
        battingFirstId: tossBattingFirst(a.id, b.id, winnerId, tossDecision),
      };
      matchId = match.id;
      d.matches.push(match);
      return d;
    });
    if (matchId) router.push(`/score?id=${matchId}`);
  };

  const createTournament = () => {
    if (oversError) { setMsg(oversError); return; }
    if (quotaError) { setMsg(quotaError); return; }
    if (!tName.trim()) { setMsg("Enter a tournament name."); return; }
    const meta = TOURNAMENT_TYPES.find((x) => x.type === tournType)!;
    if (selectedTeams.length < meta.minTeams) {
      setMsg(`${meta.label} needs at least ${meta.minTeams} teams — you have ${selectedTeams.length}.`);
      return;
    }
    const init = initialFixtures(tournType, selectedTeams);
    const t: Tournament = {
      id: uid(), name: tName.trim(), format, overs, playersPerSide: pps, quota: effectiveQuota,
      teamIds: selectedTeams, venue: venue.trim() || "Local ground",
      createdAt: new Date().toISOString().slice(0, 10),
      type: tournType, groups: init.groups, byes: init.byes,
    };
    update((d) => {
      d.tournaments.push(t);
      if (autoFixtures) {
        for (const f of init.fixtures) {
          const a = d.teams.find((x) => x.id === f.a)!;
          const b = d.teams.find((x) => x.id === f.b)!;
          d.matches.push({
            id: uid(), tournamentId: t.id,
            name: f.name ? `${f.name} · ${a.name} vs ${b.name}` : `${a.name} vs ${b.name}`,
            format, overs, playersPerSide: pps, quota: effectiveQuota,
            teamAId: a.id, teamBId: b.id, venue: t.venue,
            date: new Date().toISOString().slice(0, 10),
            status: "upcoming", stage: f.stage, innings: [],
          });
        }
      }
      return d;
    });
    router.push(`/tournament?id=${t.id}`);
  };

  /** Tournament Step 2: type a team name right there — no detour to the Team tab. */
  const addTournamentTeam = () => {
    const name = tournTeamName.trim();
    if (!name) { setMsg("Type a team name first, then tap Add team."); return; }
    if (data.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      const existing = data.teams.find((t) => t.name.toLowerCase() === name.toLowerCase())!;
      setSelectedTeams((s) => (s.includes(existing.id) ? s : [...s, existing.id]));
      setTournTeamName(""); setMsg(`${existing.name} is already added and selected.`);
      return;
    }
    const team = makeTeam(name, COLORS[data.teams.length % COLORS.length],
      squadNames([], pps));
    update((d) => { d.teams.push(team); return d; });
    setSelectedTeams((s) => [...s, team.id]);
    setTournTeamName(""); setMsg(`${name} added and selected.`);
  };

  const createTeam = () => {
    if (!teamName.trim()) { setMsg("Enter a team name."); return; }
    const names = playersText.split("\n").map((s) => s.trim()).filter(Boolean);
    const team = makeTeam(teamName.trim(), teamColor, names);
    update((d) => { d.teams.push(team); return d; });
    setTeamName(""); setPlayersText(""); setMsg(`${team.name} added.`);
  };

  const addPlayer = () => {
    const tid = playerTeamId || data.teams[0]?.id;
    if (!tid || !playerName.trim()) { setMsg("Pick a team and enter a player name."); return; }
    update((d) => {
      const t = d.teams.find((x) => x.id === tid);
      t?.players.push({ id: uid(), name: playerName.trim(), role: playerRole });
      return d;
    });
    setPlayerName(""); setMsg("Player added.");
  };

  const teamPicker = (label: string, value: string, setValue: (v: string) => void,
    newName: string, setNewName: (v: string) => void) => (
    <div>
      <span className={labelCls}>{label}</span>
      <select value={value} onChange={(e) => setValue(e.target.value)} className={inputCls}>
        <option value="">New team (name optional below)</option>
        {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {!value && (
        <input value={newName} onChange={(e) => setNewName(e.target.value)}
          placeholder="Team name (optional), e.g. Para XI" className={`${inputCls} mt-2`} />
      )}
    </div>
  );


  const compactStep2 = tab === "match" && !tournament && (matchStep === 3 || matchStep === 4);
  return (
    <div className="mx-auto max-w-3xl px-4 py-2">
      {!compactStep2 && (<>
        <h1 className="text-xl font-extrabold tracking-tight [@media(max-height:700px)]:hidden">Start new</h1>
        
      </>)}

      <div className={`${compactStep2 ? "mt-0" : "mt-3"} grid grid-cols-4 gap-1 rounded-2xl border border-line bg-surface p-1.5`} role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setMsg(null); }}
            className={`relative min-h-10 whitespace-nowrap rounded-xl px-0.5 text-[12px] font-bold sm:min-h-11 sm:px-1 sm:text-sm ${tab === key ? "text-white" : "text-muted"}`}>
            {tab === key && <motion.span layoutId="create-pill" className="absolute inset-0 rounded-xl bg-brand"
              transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      {msg && <p className="mt-4 rounded-xl bg-surface2 px-4 py-3 text-sm font-bold">{msg}</p>}

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="py-1.5">
          {tab === "match" && (tournament ? (
            <div className="space-y-5">
              <p className="rounded-xl bg-brand/5 px-4 py-3 font-semibold">
                {tournament.name} — {tournament.format === "short" ? "Short pitch" : "Long pitch"},{" "}
                {tournament.overs} overs, {tournament.playersPerSide} players a side.
                Rules come from the tournament.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {teamPicker("Team A", teamAId, setTeamAId, newA, setNewA)}
                {teamPicker("Team B", teamBId, setTeamBId, newB, setNewB)}
              </div>
              <div><span className={labelCls}>Ground / venue (optional)</span>
                <input value={venue} onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Halishahar Math" className={inputCls} /></div>
              <button onClick={createTournamentMatch} className={`${btnPrimary} min-h-14 w-full text-lg`}>
                Create match and start scoring
              </button>
            </div>
          ) : (
            <StepShell step={matchStep} total={4}
              heading={[
                "Match setup",
                "Bowling pattern",
                "Teams and players",
                "Toss",
              ][matchStep - 1]}
              onBack={matchStep > 1 ? () => { setMsg(null); setMatchStep(matchStep - 1); } : undefined}
              onNext={matchStep < 4 ? () => { setMsg(null); setMatchStep(matchStep + 1); } : undefined}
              nextLabel={["Next: Bowling pattern", "Next: Player names", "Next: Toss"][matchStep - 1]}
              compact={compactStep2}
              nextDisabled={(matchStep === 1 && !!oversError) || (matchStep === 2 && !!quotaError)}>
              {matchStep === 1 && (
                <SetupBlock format={format} overs={overs} custom={customOvers}
                  error={oversError} quota={quota} quotaError={quotaError} pps={pps}
                  onFormat={changeFormat} onPreset={pickPreset} onCustom={changeCustomOvers}
                  onQuota={setQuota} onPps={setPps} />
              )}
              {matchStep === 2 && (
                <SetupBlock part="bowling" format={format} overs={overs} custom={customOvers}
                  error={oversError} quota={quota} quotaError={quotaError} pps={pps}
                  onFormat={changeFormat} onPreset={pickPreset} onCustom={changeCustomOvers}
                  onQuota={setQuota} onPps={setPps} />
              )}
              {matchStep === 3 && (
                <>
                  <p className="text-[13px] font-semibold leading-snug text-muted">
                    Add names now, or skip — skipped players become Player 1, Player 2, Player 3…
                  </p>
                  <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface2 p-1.5" role="tablist"
                    aria-label="Choose team">
                    {([["A", "Team 1"], ["B", "Team 2"]] as const).map(([side, label]) => (
                      <button key={side} type="button" role="tab" aria-selected={squadTab === side}
                        onClick={() => setSquadTab(side)}
                        className={`min-h-10 truncate rounded-xl px-2 text-sm font-extrabold transition active:scale-[0.98] ${
                          squadTab === side ? "bg-brand text-white" : "text-muted"}`}>
                        {(side === "A" ? newA : newB).trim() || label}
                        {(side === "A" ? skipA : skipB) ? " · players skipped" : ""}
                      </button>
                    ))}
                  </div>
                  {squadTab === "A" ? (
                    <TeamSquadEditor title="Team 1" fallbackName="Team A"
                      name={newA} onName={setNewA} names={namesA} onNames={setNamesA}
                      pps={pps} skipped={skipA} onSkip={setSkipA}
                      extras={extrasA} onExtras={setExtrasA} />
                  ) : (
                    <TeamSquadEditor title="Team 2" fallbackName="Team B"
                      name={newB} onName={setNewB} names={namesB} onNames={setNamesB}
                      pps={pps} skipped={skipB} onSkip={setSkipB}
                      extras={extrasB} onExtras={setExtrasB} />
                  )}
                  <p className="text-center text-[12px] font-semibold leading-tight text-muted">
                    Both teams can skip — {squadTab === "A" ? "Team 2" : "Team 1"} is on the other tab.
                  </p>
                  {!(skipA && skipB) && (
                    <button type="button"
                      onClick={() => { setSkipA(true); setSkipB(true); }}
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/50 bg-surface text-sm font-extrabold text-brand transition active:scale-[0.98]">
                      Skip both player lists
                    </button>
                  )}
                </>
              )}
              {matchStep === 4 && (
                <>
                  <section>
                    <SectionHeading>Who won the toss?</SectionHeading>
                    <div className="grid grid-cols-2 gap-3">
                      {([["A", newA.trim() || "Team A"], ["B", newB.trim() || "Team B"]] as const)
                        .map(([side, label]) => (
                          <button key={side} type="button" aria-pressed={tossWinner === side}
                            onClick={() => setTossWinner(side)}
                            className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 p-3 text-lg font-extrabold transition active:scale-[0.98] [@media(max-height:700px)]:min-h-12 [@media(max-height:700px)]:p-2 [@media(max-height:700px)]:text-base ${
                              tossWinner === side ? "border-brand bg-brand/10 shadow-[inset_0_0_0_1px_var(--brand)]" : "border-line bg-surface"}`}>
                            {label}
                            {tossWinner === side && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-extrabold uppercase tracking-wide text-brand">
                                Won the toss
                              </span>
                            )}
                          </button>
                        ))}
                    </div>
                  </section>
                  <section>
                    <SectionHeading>
                      {tossWinner
                        ? `${tossWinner === "A" ? (newA.trim() || "Team A") : (newB.trim() || "Team B")} chose to…`
                        : "The winner chose to…"}
                    </SectionHeading>
                    <div className="grid grid-cols-2 gap-3">
                      {([["bat", "Bat first"], ["bowl", "Bowl first"]] as const).map(([choice, label]) => (
                        <button key={choice} type="button" aria-pressed={tossDecision === choice}
                          onClick={() => setTossDecision(choice)}
                          className={`min-h-20 rounded-2xl border-2 p-3 text-lg font-extrabold transition active:scale-[0.98] [@media(max-height:700px)]:min-h-12 [@media(max-height:700px)]:p-2 [@media(max-height:700px)]:text-base ${
                            tossDecision === choice ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>
                  {tossWinner && tossDecision && (
                    <p className="rounded-2xl bg-brand/5 px-4 py-3.5 text-center font-bold [@media(max-height:700px)]:py-2">
                      {(tossWinner === "A") === (tossDecision === "bat")
                        ? (newA.trim() || "Team A") : (newB.trim() || "Team B")} will bat first.
                    </p>
                  )}
                  <div><span className={labelCls}>Ground / venue (optional)</span>
                    <input value={venue} onChange={(e) => setVenue(e.target.value)}
                      placeholder="e.g. Halishahar Math" className={inputCls} /></div>
                  <button onClick={createQuickMatch} disabled={!tossWinner || !tossDecision}
                    className={`${btnPrimary} min-h-16 w-full text-xl disabled:cursor-not-allowed disabled:opacity-40 [@media(max-height:700px)]:min-h-12 [@media(max-height:700px)]:text-lg`}>
                    Start match
                  </button>
                </>
              )}
            </StepShell>
          ))}

          {tab === "tournament" && (
            <StepShell step={tournStep} total={4}
              heading={["Tournament setup", "Bowling pattern", "Tournament type", "Name and teams"][tournStep - 1]}
              onBack={tournStep > 1 ? () => { setMsg(null); setTournStep(tournStep - 1); } : undefined}
              onNext={tournStep < 4 ? () => { setMsg(null); setTournStep(tournStep + 1); } : undefined}
              nextLabel={["Next: Bowling pattern", "Next: Tournament type", "Next: Name and teams"][tournStep - 1]}
              nextDisabled={(tournStep === 1 && !!oversError) || (tournStep === 2 && !!quotaError)}>
              {tournStep === 1 && (
                <SetupBlock format={format} overs={overs} custom={customOvers}
                  error={oversError} quota={quota} quotaError={quotaError} pps={pps}
                  onFormat={changeFormat} onPreset={pickPreset} onCustom={changeCustomOvers}
                  onQuota={setQuota} onPps={setPps} />
              )}
              {tournStep === 2 && (
                <SetupBlock part="bowling" format={format} overs={overs} custom={customOvers}
                  error={oversError} quota={quota} quotaError={quotaError} pps={pps}
                  onFormat={changeFormat} onPreset={pickPreset} onCustom={changeCustomOvers}
                  onQuota={setQuota} onPps={setPps} />
              )}
              {tournStep === 3 && (
                <>
                  <div>
                    <span className={labelCls}>Tournament type</span>
                    <div className="grid grid-cols-2 gap-2">
                      {TOURNAMENT_TYPES.map((meta) => (
                        <button key={meta.type} type="button" onClick={() => setTournType(meta.type)}
                          aria-pressed={tournType === meta.type}
                          className={`min-h-12 rounded-2xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                            tournType === meta.type ? "border-brand bg-brand/10 shadow-[inset_0_0_0_1px_var(--brand)]" : "border-line bg-surface"}`}>
                          <span className="block text-sm font-extrabold leading-tight">{meta.label}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-muted">{meta.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {tournStep === 4 && (
                <>
                  <div><span className={labelCls}>Tournament name</span>
                    <input value={tName} onChange={(e) => setTName(e.target.value)}
                      placeholder="e.g. Para Short Pitch Cup 2026" className={inputCls} /></div>
                  <div><span className={labelCls}>Ground / venue</span>
                    <input value={venue} onChange={(e) => setVenue(e.target.value)}
                      placeholder="e.g. Halishahar Math" className={inputCls} /></div>
                  <div>
                    <span className={labelCls}>Add teams — type a name and tap Add team</span>
                    <div className="flex gap-2">
                      <input value={tournTeamName} onChange={(e) => setTournTeamName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTournamentTeam(); } }}
                        aria-label="New team name" autoComplete="off" enterKeyHint="done"
                        placeholder="Team name, e.g. Para XI" className={inputCls} />
                      <button type="button" onClick={addTournamentTeam}
                        className={`${btnPrimary} min-h-12 shrink-0`}>
                        Add team
                      </button>
                    </div>
                    <p className="mt-1.5 text-[13px] font-semibold text-muted">
                      Add at least 2 teams. Players become Player 1, Player 2 … and
                      can be renamed later from the Team tab.
                    </p>
                  </div>
                  <div>
                    <span className={labelCls}>
                      Teams in this tournament ({selectedTeams.length} selected — tap to select or remove)
                    </span>
                    {data.teams.length === 0
                      ? <p className="text-sm text-muted">No teams yet — type a team name above and tap Add team.</p>
                      : <div className="flex flex-wrap gap-2">
                          {data.teams.map((t) => {
                            const on = selectedTeams.includes(t.id);
                            return (
                              <button key={t.id} type="button"
                                onClick={() => setSelectedTeams(on
                                  ? selectedTeams.filter((x) => x !== t.id) : [...selectedTeams, t.id])}
                                className={`min-h-12 rounded-xl border-2 px-4 font-bold transition active:scale-95 ${
                                  on ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>
                                {t.name}
                              </button>
                            );
                          })}
                        </div>}
                  </div>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 font-semibold">
                    <input type="checkbox" checked={autoFixtures} onChange={(e) => setAutoFixtures(e.target.checked)}
                      className="h-5 w-5 accent-[#5b1220]" />
                    Auto-generate fixtures for this tournament type
                  </label>
                  <button onClick={createTournament} className={`${btnPrimary} min-h-14 w-full text-lg`}>
                    Create tournament
                  </button>
                </>
              )}
            </StepShell>
          )}

          {tab === "team" && (
            <div className="space-y-5">
              <div><span className={labelCls}>Team name</span>
                <input value={teamName} onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Agrabad Royals" className={inputCls} /></div>
              <div><span className={labelCls}>Team colour</span>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setTeamColor(c)}
                      className={`h-12 w-12 rounded-full transition active:scale-90 ${teamColor === c ? "ring-4 ring-brand/40" : ""}`}
                      style={{ background: c }} />
                  ))}
                </div></div>
              <div><span className={labelCls}>Player names (one per line — optional, can add later)</span>
                <textarea value={playersText} onChange={(e) => setPlayersText(e.target.value)} rows={6}
                  placeholder={"Ariful Islam\nTanvir Hasan\nRakibul Hasan"}
                  className={`${inputCls} py-3`} /></div>
              <button onClick={createTeam} className={`${btnPrimary} min-h-14 w-full text-lg`}>Add team</button>
              {data.teams.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4">
                  <p className="mb-2 font-extrabold">Your teams ({data.teams.length})</p>
                  <p className="mb-2 text-[13px] text-muted">Tap a name to rename the team.</p>
                  <ul className="space-y-1.5 text-sm">
                    {data.teams.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3">
                        <input key={t.name} defaultValue={t.name} aria-label={`Rename ${t.name}`}
                          onBlur={(e) => {
                            const name = e.target.value.trim();
                            if (!name || name === t.name) { e.target.value = t.name; return; }
                            update((d) => {
                              const team = d.teams.find((x) => x.id === t.id);
                              if (team) {
                                team.name = name;
                                team.short = name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "TM";
                              }
                              for (const m of d.matches) {
                                const a = d.teams.find((x) => x.id === m.teamAId);
                                const b = d.teams.find((x) => x.id === m.teamBId);
                                if (a && b) m.name = `${a.name} vs ${b.name}`;
                              }
                              return d;
                            });
                          }}
                          className="min-h-11 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 font-semibold transition hover:border-line focus:border-brand focus:outline-none" />
                        <span className="shrink-0 text-muted">{t.players.length} players</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === "player" && (
            <div className="space-y-5">
              <div><span className={labelCls}>Which team?</span>
                <select value={playerTeamId || data.teams[0]?.id || ""} onChange={(e) => setPlayerTeamId(e.target.value)}
                  className={inputCls}>
                  {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select></div>
              <div><span className={labelCls}>Player name</span>
                <input value={playerName} onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="e.g. Ariful Islam" className={inputCls} /></div>
              <div><span className={labelCls}>Role</span>
                <div className="flex flex-wrap gap-2">
                  {["Batter", "Bowler", "All-rounder", "Wicket-keeper"].map((r) => (
                    <button key={r} type="button" onClick={() => setPlayerRole(r)}
                      className={`min-h-12 rounded-xl border-2 px-4 font-bold transition active:scale-95 ${
                        playerRole === r ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>{r}</button>
                  ))}
                </div></div>
              <button onClick={addPlayer} className={`${btnPrimary} min-h-14 w-full text-lg`}>Add player</button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

    </div>
  );
}

export default function CreatePage() {
  return <Suspense fallback={<LoadingSkeleton />}><CreateInner /></Suspense>;
}
