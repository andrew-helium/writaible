// Counts requests in memory. On a host that runs several copies of the server (Vercel does), each copy counts on its
// own, so the limits are approximate: they stop one visitor from running up the bill, not a determined attacker.
// For a hard ceiling on cost, also set a spending cap on the Gemini key in Google Cloud.

const hits = new Map<string, number[]>();
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const LONGEST_WINDOW = DAY;
const PRUNE_AT = 5000;

export type RateRule = { key: string; limit: number; windowMs: number };

function prune(now: number) {
  for (const [key, stamps] of hits) {
    if (stamps.length === 0 || now - stamps[stamps.length - 1] >= LONGEST_WINDOW) hits.delete(key);
  }
}

function recent(key: string, windowMs: number, now: number) {
  return (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
}

/** Counts one request against every rule, but only when all of them have room, so a refused request costs nothing. */
export function allowRates(rules: RateRule[]) {
  const now = Date.now();
  if (hits.size > PRUNE_AT) prune(now);
  const kept = rules.map((rule) => recent(rule.key, rule.windowMs, now));
  if (kept.some((stamps, index) => stamps.length >= rules[index].limit)) {
    rules.forEach((rule, index) => hits.set(rule.key, kept[index]));
    return false;
  }
  rules.forEach((rule, index) => hits.set(rule.key, [...kept[index], now]));
  return true;
}

export function allowRate(key: string, limit: number, windowMs: number) {
  return allowRates([{ key, limit, windowMs }]);
}

/** Who is asking: the address the host reports. Vercel sets x-forwarded-for itself, so a visitor cannot choose it. */
export function visitorId(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local";
}

/** Gemini requests, per visitor and for the whole site. Change the numbers here. */
export const GEMINI_LIMITS = {
  tutor: [
    { name: "tutor-10m", limit: 12, windowMs: 10 * MINUTE },
    { name: "tutor-day", limit: 80, windowMs: DAY },
  ],
  structure: [
    { name: "structure-10m", limit: 4, windowMs: 10 * MINUTE },
    { name: "structure-day", limit: 15, windowMs: DAY },
  ],
  /** Shared by every visitor, so a crowd or a bot cannot run up the bill. */
  site: [
    { name: "site-10m", limit: 300, windowMs: 10 * MINUTE },
    { name: "site-day", limit: 3000, windowMs: DAY },
  ],
};

/** May this visitor send one more request of this kind to Gemini? Counts it when yes. */
export function allowGemini(kind: "tutor" | "structure", visitor: string) {
  return allowRates([
    ...GEMINI_LIMITS[kind].map((rule) => ({ key: `gemini:${rule.name}:${visitor}`, limit: rule.limit, windowMs: rule.windowMs })),
    ...GEMINI_LIMITS.site.map((rule) => ({ key: `gemini:${rule.name}`, limit: rule.limit, windowMs: rule.windowMs })),
  ]);
}
