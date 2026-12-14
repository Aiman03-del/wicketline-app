"use client";
import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { fadeUp, btnPrimary } from "@/components/ui";

const SECTIONS: [string, string[]][] = [
  ["Long pitch — international rules", [
    "Full international cricket rules, with no changes. Matches can be up to 50 overs.",
    "The ball after a no-ball is a free hit — only a run out can dismiss the batter.",
    "Bowling quota is automatic: each bowler may bowl at most one fifth of the total overs. 4 in a 20-over match, 2 in 10 overs, 10 in 50 overs.",
    "No bowler can bowl two overs in a row.",
  ]],
  ["Short pitch — local rules", [
    "Almost the same rules, with two differences. Matches can be up to 20 overs.",
    "No free hit after a no-ball.",
    "Hitting a six off a legal ball means the batter is OUT — no runs are added and the wicket falls. (A six off a no-ball is not out; the runs count.)",
    "The admin sets the bowling quota: the normal max per bowler, how many bowlers may exceed it, and up to how many overs. For example, in 8 overs one bowler may bowl 3 and the rest at most 2; in 10 overs two bowlers may bowl 3; in 12 overs one may bowl 4 and the rest at most 3.",
    "The quota is locked once the match starts. When a bowler is out of quota, the system will not let you select them.",
  ]],
  ["In both formats", [
    "Wides and no-balls are not legal balls — an over needs 6 legal balls.",
    "No bowler can bowl two overs in a row.",
    "Points table: win = 2 points, tie = 1 point. For NRR, an all-out innings counts as the full overs.",
    "Scored a ball by mistake? Undo it and fix it.",
  ]],
  ["Login and live links", [
    "Without login: everything works — tournaments, matches, scoring.",
    "With login: whoever creates a tournament is its owner, with full control, and appoints the scorer. Data is saved in the cloud, everyone can follow the public live link, and records are permanent.",
    "The opposing team can open the link and log in to watch the live score, but cannot change it unless the owner grants scorer permission. Only one scorer enters balls at a time, so the same ball is never recorded twice.",
    "Public viewers need no login — the link is enough to watch live.",
    "After logging in, you will get an option to import the tournaments and matches you already saved into your account.",
  ]],
];

export default function Rules() {
  const [active, setActive] = useState(0);
  const [title, points] = SECTIONS[active];
  return (
    <div className="mx-auto max-w-5xl px-4 py-3">
      <motion.div {...fadeUp}>
        <h1 className="text-2xl font-extrabold tracking-tight">Match rules</h1>
        <p className="mt-1 text-sm text-muted">Pick long pitch or short pitch when creating a match, and the system scores by those rules.</p>
      </motion.div>
      <div className="mt-3 grid grid-cols-4 gap-1 rounded-2xl border border-line bg-surface p-1.5" role="tablist" aria-label="Rule sections">
        {SECTIONS.map(([t], i) => (
          <button key={t} type="button" role="tab" aria-selected={active === i} onClick={() => setActive(i)}
            className={`relative min-h-11 rounded-xl px-1 text-[11px] font-extrabold leading-tight transition sm:text-sm ${active === i ? "text-white" : "text-muted"}`}>
            {active === i && <motion.span layoutId="rules-pill" className="absolute inset-0 rounded-xl bg-brand"
              transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative">{t.split(" — ")[0]}</span>
          </button>
        ))}
      </div>
      <motion.section key={title} {...fadeUp} className="mt-3 rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-2 text-base font-extrabold">{title}</h2>
        <ul className="space-y-1.5 text-sm leading-snug">
          {points.map((p) => (
            <li key={p} className="flex gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{p}
            </li>
          ))}
        </ul>
      </motion.section>
      <Link href="/create" className={`${btnPrimary} mt-3 min-h-12 w-full`}>Start match</Link>
    </div>
  );
}
