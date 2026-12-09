import { TUTOR_FUNCTIONS, type Disposition, type LogEntry, type TutorAllowance, type TutorFunctionId, type TutorPoint } from "@/lib/types";

export const SUGGESTION_TEXT_LIMIT = 600;
export const SUGGESTION_NOTE_LIMIT = 2000;

const DISPOSITIONS = new Set<Disposition>(["used", "adapted", "unused"]);
const FUNCTION_IDS = new Set<string>(TUTOR_FUNCTIONS.map((item) => item.id));

export const DECISION_LABEL: Record<Disposition, string> = { used: "Used", adapted: "Adapted", unused: "Didn’t use" };

export function isTutorFunction(value: unknown): value is TutorFunctionId {
  return typeof value === "string" && FUNCTION_IDS.has(value);
}

/**
 * Whether the tutor may put its own words into a suggestion. The function it names has to be one
 * that is allowed; a suggestion that names none is kept only when nothing is restricted.
 */
export function mayPropose(allowed: TutorAllowance, fn: TutorFunctionId | undefined) {
  return fn ? allowed[fn] : TUTOR_FUNCTIONS.every((item) => allowed[item.id]);
}

/** What a suggestion's proposed words are for, in the writer's terms. */
export function proposalLabel(point: TutorPoint) {
  if (!point.suggestion) return "";
  if (point.kind === "add") return point.phrase ? "Suggested addition, after this place" : "Suggested addition";
  return "Suggested revision";
}

/** A suggestion as it is saved: only the fields that hold something. */
export function cleanPoint(raw: unknown): TutorPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.phrase !== "string" || typeof item.reason !== "string") return null;
  const point: TutorPoint = { phrase: item.phrase.slice(0, 320), reason: item.reason.slice(0, 500) };
  const suggestion = typeof item.suggestion === "string" ? item.suggestion.trim().slice(0, SUGGESTION_TEXT_LIMIT) : "";
  if (suggestion) {
    point.kind = item.kind === "add" ? "add" : "revise";
    point.suggestion = suggestion;
  }
  if (isTutorFunction(item.function)) point.function = item.function;
  if (typeof item.disposition === "string" && DISPOSITIONS.has(item.disposition as Disposition)) {
    point.disposition = item.disposition as Disposition;
  }
  if (item.applied === true && point.suggestion && point.disposition) point.applied = true;
  if (typeof item.note === "string" && item.note) point.note = item.note.slice(0, SUGGESTION_NOTE_LIMIT);
  // A suggestion with no place and no words has nothing to show.
  if (!point.phrase && !point.suggestion) return null;
  return point;
}

/**
 * The words to look for in the page for a suggestion: the place it is about, or, once its proposed
 * words have been put in, those words.
 */
export function pointAnchor(point: TutorPoint) {
  return point.applied && point.suggestion ? point.suggestion : point.phrase;
}

/** Whether the writer decides on this entry one suggestion at a time, rather than once for the reply. */
export function hasSuggestions(entry: Pick<LogEntry, "points">) {
  return (entry.points ?? []).length > 0;
}

/**
 * Records what the writer decided about one suggestion. Choosing the same thing again clears it.
 * `afterText` is the page as it stands, kept as the entry's "after".
 */
export function decidePoint(entry: LogEntry, index: number, disposition: Disposition, afterText: string): LogEntry {
  const points = entry.points ?? [];
  if (!points[index]) return entry;
  return {
    ...entry,
    afterText,
    points: points.map((point, at) => {
      if (at !== index) return point;
      const next = { ...point };
      if (point.disposition === disposition) delete next.disposition;
      else next.disposition = disposition;
      return next;
    }),
  };
}

/** The writer's note on one suggestion, shown and used only while it is marked adapted. */
export function notePoint(entry: LogEntry, index: number, note: string, afterText: string): LogEntry {
  const points = entry.points ?? [];
  if (!points[index]) return entry;
  return {
    ...entry,
    afterText,
    points: points.map((point, at) => {
      if (at !== index) return point;
      const next = { ...point };
      if (note) next.note = note.slice(0, SUGGESTION_NOTE_LIMIT);
      else delete next.note;
      return next;
    }),
  };
}

/** The note that counts for a suggestion: the one written for an adapted suggestion. */
export function pointNote(point: TutorPoint) {
  return point.disposition === "adapted" ? (point.note ?? "").trim() : "";
}

/** How many of an entry's suggestions the writer used, adapted, did not use, and has not decided. */
export function decisionCounts(entry: Pick<LogEntry, "points">) {
  const counts = { used: 0, adapted: 0, unused: 0, open: 0 };
  for (const point of entry.points ?? []) {
    if (point.disposition) counts[point.disposition] += 1;
    else counts.open += 1;
  }
  return counts;
}

/**
 * One line on what the writer did with a reply: the choice for the whole reply when it had no
 * separate suggestions, or a count such as "1 used · 1 adapted · 2 not decided".
 */
export function decisionSummary(entry: Pick<LogEntry, "points" | "disposition">) {
  if (!hasSuggestions(entry)) return entry.disposition ? DECISION_LABEL[entry.disposition] : "";
  const counts = decisionCounts(entry);
  if (counts.used + counts.adapted + counts.unused === 0) return "";
  return [
    counts.used ? `${counts.used} used` : "",
    counts.adapted ? `${counts.adapted} adapted` : "",
    counts.unused ? `${counts.unused} not used` : "",
    counts.open ? `${counts.open} not decided` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A few words that name a suggestion: its proposed words if it has any, or else the place it is about. */
export function pointName(point: TutorPoint, max = 120) {
  const text = (point.suggestion || point.phrase || point.reason).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
