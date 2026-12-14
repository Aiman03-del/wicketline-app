"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Share2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { ensureTournamentCode, findTournamentByCode, listTournamentMembers, tournamentAccess, type TournamentMember } from "@/lib/cloud";
import { normalizeJoinCode } from "@/lib/join-code";
import { btnPrimary } from "./ui";
import { LoginModal } from "./cloud-ui";

/** eFootball-style room entry: "Join tournament" button beside
 *  "Create tournament" opens a modal; entering the code in the modal
 *  validates it, then takes you to the tournament room. Joining requires
 *  login: guests get the login modal first, then the code modal. */
export function JoinTournamentButton({ className }: { className?: string }) {
  const { user } = useStore();
  const [step, setStep] = useState<null | "login" | "code">(null);

  // Return from Google login: reopen the code modal automatically.
  useEffect(() => {
    if (!user) return;
    try {
      if (sessionStorage.getItem("wicketline:pending-join") === "code") {
        sessionStorage.removeItem("wicketline:pending-join");
        setStep("code");
      }
    } catch { /* private mode */ }
  }, [user]);

  const start = () => {
    if (user) { setStep("code"); return; }
    try { sessionStorage.setItem("wicketline:pending-join", "code"); } catch { /* ignore */ }
    setStep("login");
  };
  return (
    <>
      <button type="button" onClick={start}
        className={className ?? btnPrimary}>
        Join tournament
      </button>
      {step === "login" && (
        <LoginModal title="Log in to join"
          message="Joining a tournament needs an account. Log in with Google or email, then enter the room code."
          onClose={() => setStep(null)}
          onDone={() => setStep("code")} />
      )}
      {step === "code" && <JoinTournamentModal onClose={() => setStep(null)} />}
    </>
  );
}

function JoinTournamentModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const go = async () => {
    const normalized = normalizeJoinCode(code);
    if (!normalized) {
      setErr("That code does not look right. Codes look like WL-7K4P9Q — check and try again.");
      return;
    }
    setBusy(true); setErr("");
    try {
      const found = await findTournamentByCode(normalized);
      if (!found) {
        setErr("No tournament found for this code. Check the code and try again.");
        setBusy(false);
        return;
      }
      onClose();
      router.push(`/tournament?code=${normalized}`);
    } catch {
      setErr("Could not check that code. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Join tournament"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-surface p-6 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-extrabold">
            Join tournament
          </h2>
          <button type="button" onClick={onClose} aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface2 text-muted transition hover:text-ink">
            <X size={18} />
          </button>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Enter the room code from the organizer to open the tournament and join it.
        </p>
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <input ref={inputRef} value={code} aria-label="Tournament join code"
            onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(""); }}
            placeholder="WL-XXXXXX" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            className="score-num min-h-16 w-full rounded-2xl border border-line bg-surface px-4 text-center text-3xl font-extrabold uppercase tracking-[0.18em] placeholder:text-muted/50" />
          {err && <p className="mt-2.5 text-sm font-bold text-live">{err}</p>}
          <button type="submit" disabled={busy}
            className={`${btnPrimary} mt-4 min-h-14 w-full text-base`}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Checking code...</> : "Join tournament"}
          </button>
        </form>
      </div>
    </div>
  );
}

/** Copy with fallback for older browsers / non-secure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

/** Join code with one-click copy: tapping the code itself copies it, and a
 *  big Copy button sits beside it. No select-and-copy needed. */
export function CopyableCode({ code, large = false }: { code: string; large?: boolean }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    const ok = await copyText(code);
    setState(ok ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(""), 1500);
  };
  const label = state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy";
  if (!large) return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={copy} aria-label={`Copy join code ${code}`}
        className="score-num min-h-11 rounded-xl bg-brand px-3.5 text-base font-extrabold tracking-[0.12em] text-white transition hover:brightness-110 active:scale-[0.98]">
        {code}
      </button>
      <button type="button" onClick={copy} aria-live="polite"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-sm font-bold text-ink transition hover:border-brand/60 active:scale-[0.98]">
        <Copy size={16} /> {label}
      </button>
    </span>
  );
  return (
    <div className="mt-3 flex items-stretch gap-2.5">
      <button type="button" onClick={copy} aria-label={`Copy join code ${code}`}
        className="score-num min-h-16 flex-1 rounded-2xl bg-brand px-3 py-4 text-center text-3xl font-extrabold tracking-[0.12em] text-white transition hover:brightness-110 active:scale-[0.99] sm:text-5xl">
        {code}
      </button>
      <button type="button" onClick={copy} aria-live="polite"
        className="inline-flex min-h-16 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-brand/40 bg-surface px-2 text-sm font-extrabold text-brand transition hover:border-brand active:scale-[0.98] sm:w-28">
        <Copy size={20} /> {label}
      </button>
    </div>
  );
}

export function MembersList({ members }: { members: TournamentMember[] }) {
  if (members.length === 0)
    return <p className="text-sm text-muted">Nobody has joined with the code yet. Share it with your players.</p>;
  return (
    <ul className="space-y-1.5">
      {members.map((m, i) => (
        <li key={`${m.displayName}-${m.createdAt}-${i}`}
          className="flex items-center justify-between gap-3 rounded-xl bg-surface2 px-3.5 py-2.5 text-sm">
          <span className="font-bold">{i + 1}. {m.displayName}</span>
          <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold uppercase text-brand">
            {m.role}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Big room code on the owner's tournament page + who joined.
 *  Guest tournaments have no code until the owner logs in. */
export function TournamentCodePanel({ tournamentId }: { tournamentId: string }) {
  const { user, mode } = useStore();
  const [code, setCode] = useState("");
  const [members, setMembers] = useState<TournamentMember[] | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const access = tournamentAccess(tournamentId);

  useEffect(() => {
    if (mode !== "cloud" || !user) return;
    let live = true;
    listTournamentMembers(tournamentId)
      .then((m) => { if (live) setMembers(m); })
      .catch(() => { if (live) setMembers([]); });
    if (access === "viewer" || access === "scorer") return () => { live = false; };
    // Owner (or just created, access not recorded yet): fetch/create code.
    // A brand-new tournament may still be saving — retry a few times.
    let tries = 0;
    const attempt = () => {
      ensureTournamentCode(tournamentId)
        .then((c) => { if (live) { setCode(c); setErr(""); } })
        .catch((e) => {
          if (!live) return;
          if (++tries < 4) setTimeout(attempt, 1500);
          else setErr(e instanceof Error ? e.message : "Could not load the join code");
        });
    };
    attempt();
    return () => { live = false; };
  }, [tournamentId, mode, user, access]);

  if (mode !== "cloud" || !user) return (
    <div className="mt-5 rounded-2xl border border-dashed border-line bg-surface p-5">
      <h2 className="flex items-center gap-2 font-extrabold">
        Tournament join code
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Log in as the organizer to get a room code like <b className="text-ink">WL-7K4P9Q</b> for
        this tournament. Players log in, enter the code, and join the tournament.
      </p>
    </div>
  );

  const copy = async (text: string, label: string) => {
    const ok = await copyText(text);
    setCopied(ok ? label : "Copy failed — tap the code again");
    setTimeout(() => setCopied(""), 1500);
  };
  const share = async () => {
    const url = `${window.location.origin}/tournament?code=${code}`;
    const text = `Join my Wicketline tournament room with code ${code}: ${url}`;
    if (navigator.share) { try { await navigator.share({ title: "Wicketline tournament", text, url }); return; } catch { /* fall through */ } }
    void copy(text, "share");
  };

  return (
    <div className="mt-5 rounded-2xl border border-brand/25 bg-brand/[0.04] p-5">
      <h2 className="flex items-center gap-2 font-extrabold">
        Tournament join code
      </h2>
      {access === "viewer" || access === "scorer" ? (
        <p className="mt-1 text-sm text-muted">
          You joined this tournament room as a {access}. The organizer shares the code with players.
        </p>
      ) : code ? (
        <>
          <p className="mt-1 text-sm text-muted">
            Share this code with your players. They log in on Wicketline, tap
            Join tournament, enter this code, and join.
          </p>
          <CopyableCode code={code} large />
          <p className="mt-1.5 text-center text-xs font-semibold text-muted">
            Tap the code or the Copy button to copy it.
          </p>
          <button onClick={share} className={`${btnPrimary} mt-3 min-h-14 w-full text-base`}>
            <Share2 size={16} /> {copied === "share" ? "Copied" : "Share code"}
          </button>
          {copied.startsWith("Copy failed") && (
            <p className="mt-2 text-sm font-bold text-live">{copied}</p>
          )}
        </>
      ) : err ? (
        <p className="mt-2 text-sm font-bold text-live">
          Join code could not be loaded: {err}
        </p>
      ) : (
        <p className="mt-2 text-sm font-semibold text-muted">Loading your join code...</p>
      )}
      <h3 className="mb-2 mt-5 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-muted">
        Joined players{members ? ` (${members.length})` : ""}
      </h3>
      {members === null
        ? <p className="text-sm text-muted">Loading...</p>
        : <MembersList members={members} />}
    </div>
  );
}
