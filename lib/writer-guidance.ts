import type { Disposition, LogEntry } from "@/lib/types";

export interface WriterNote {
  text: string;
  disposition: Disposition | "";
}

export function writerNotesFrom(log: LogEntry[]): WriterNote[] {
  const notes: WriterNote[] = [];
  for (const entry of log) {
    const verdict =
      entry.rulingVerdict === "false"
        ? `Chose to see the answer anyway${entry.rulingFunction ? ` and lifted ${entry.rulingFunction}` : ""}.`
        : entry.rulingVerdict === "true"
          ? "Chose not to see an answer the tutor held back."
          : "";
    const parts = [
      entry.studentRequest.trim() ? `Asked: ${entry.studentRequest.trim()}` : "",
      entry.source === "self" && entry.purpose.trim() ? `Reported: ${entry.purpose.trim()}` : "",
      entry.changeNote.trim() ? `Decided: ${entry.changeNote.trim()}` : "",
      verdict,
    ].filter(Boolean);
    if (parts.length === 0 && !entry.disposition) continue;
    notes.push({
      text: parts.join(" ") || `Marked the last suggestion ${entry.disposition}.`,
      disposition: entry.disposition ?? "",
    });
    if (notes.length >= 8) break;
  }
  return notes;
}
