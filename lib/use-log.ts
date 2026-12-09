import { decisionSummary, pointNote } from "@/lib/suggestions";
import { formatWhen } from "@/lib/text";
import { STEP_META, tutorSourceLabel, type LogEntry } from "@/lib/types";

/** How one use of AI ended. `held` means the tutor did not answer because of the functions in Settings. */
export type LogOutcome = "answered" | "held" | "self";

/** One line of the short AI use log: where and when, what the writer gave, and what came of it. */
export interface LogLine {
  id: string;
  /** The step, and the section when the entry belongs to one. */
  step: string;
  /** The day and the time. */
  when: string;
  tool: string;
  asked: string;
  outcome: LogOutcome;
  outcomeLabel: string;
  /** What the writer chose when the tutor did not answer. Empty otherwise, or when they have not chosen. */
  choice: string;
  /** What the writer decided: one choice for the reply, or a count across its suggestions. */
  marked: string;
  note: string;
}

export function logLine(entry: LogEntry): LogLine {
  const stepLabel = STEP_META[entry.step].label;
  const section = entry.sectionTitle.trim();
  const self = entry.source === "self";
  const held = !self && Boolean(entry.ruling) && !entry.rulingAccepted;
  return {
    id: entry.id,
    step: section && section !== stepLabel ? `${stepLabel} · ${section}` : stepLabel,
    when: formatWhen(entry.createdAt),
    // No tool ran when the tutor held the answer back.
    tool: self ? entry.tool.trim() || "Another tool" : held ? "" : tutorSourceLabel(entry.source),
    asked: entry.studentRequest.trim() || entry.purpose.trim(),
    outcome: self ? "self" : held ? "held" : "answered",
    outcomeLabel: self ? "Self-reported" : held ? "Tutor did not answer" : "Tutor answered",
    choice: !held
      ? ""
      : entry.rulingVerdict === "false"
        ? "You chose to see the answer anyway."
        : entry.rulingVerdict === "true"
          ? "You chose not to see an answer."
          : "",
    marked: decisionSummary(entry),
    note: [entry.changeNote.trim(), ...(entry.points ?? []).map(pointNote)].filter(Boolean).join(" "),
  };
}
