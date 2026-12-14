/** Tournament room join codes, eFootball style: WL-7K4P9Q.
 *  Alphabet excludes 0/O and 1/I so codes are easy to read aloud. */
export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;

export function generateJoinCode(random: () => number = Math.random): string {
  let body = "";
  for (let i = 0; i < JOIN_CODE_LENGTH; i++)
    body += JOIN_CODE_ALPHABET[Math.floor(random() * JOIN_CODE_ALPHABET.length) % JOIN_CODE_ALPHABET.length];
  return `WL-${body}`;
}

/** Accept "WL-7K4P9Q", "wl 7k4p9q", "7K4P9Q" -> "WL-7K4P9Q"; else null. */
export function normalizeJoinCode(input: string): string | null {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = cleaned.startsWith("WL") && cleaned.length === JOIN_CODE_LENGTH + 2
    ? cleaned.slice(2) : cleaned;
  if (body.length !== JOIN_CODE_LENGTH) return null;
  if (![...body].every((c) => JOIN_CODE_ALPHABET.includes(c))) return null;
  return `WL-${body}`;
}

export const isValidJoinCode = (input: string) => normalizeJoinCode(input) !== null;

/** Stable per-device id so a guest player joins once per tournament room,
 *  no account needed. Stored only in this browser. */
export function deviceId(): string {
  const KEY = "wicketline:device-id";
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)
        .replace(/[^A-Za-z0-9_-]/g, "-");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return `device-${Math.random().toString(36).slice(2, 14)}`;
  }
}
