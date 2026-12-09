import { projectLabel } from "@/lib/project-data";
import { DECISION_LABEL, hasSuggestions, pointNote } from "@/lib/suggestions";
import type { LogEntry, Project } from "@/lib/types";
import { STEP_META } from "@/lib/types";
import { formatWhen } from "@/lib/text";

function toolLabel(entry: LogEntry) {
  if (entry.source === "self") return entry.tool || "Unnamed tool";
  if (entry.source === "offline") return "WritAIble on-device prompt";
  if (entry.source === "lovable") return entry.tool || "Lovable AI";
  return entry.tool || "Gemini";
}

export function buildDisclosure(project: Project, entries: LogEntry[]) {
  const title = projectLabel(project);
  const chosen = entries.filter((entry) => entry.included);
  const lines = [
    `AI use disclosure — ${title}`,
    "",
    "I used the following assistance while working on this project. Entries marked self-reported were added by me for tools I used outside WritAIble. On-device prompts were generated in the app and stayed on this device. Entries marked Gemini were questions and page excerpts sent to Google’s Gemini API.",
    "",
  ];
  if (chosen.length === 0) {
    lines.push("No entries are included in this preview.");
    return lines.join("\n");
  }
  chosen.forEach((entry, index) => {
    const step = STEP_META[entry.step]?.label ?? entry.step;
    const where = entry.sectionTitle ? `${step} · ${entry.sectionTitle}` : step;
    lines.push(`${index + 1}. ${where}`);
    lines.push(`   When: ${formatWhen(entry.createdAt)}`);
    if (entry.source === "self") lines.push("   Label: Self-reported");
    else if (entry.source === "offline") lines.push("   Label: On-device prompt");
    else if (entry.source === "gemini") lines.push("   Label: Gemini");
    else if (entry.source === "lovable") lines.push("   Label: Lovable AI");
    lines.push(`   Tool: ${toolLabel(entry)}`);
    if (entry.purpose.trim()) lines.push(`   Purpose: ${entry.purpose.trim()}`);
    if (entry.includeExcerpt) {
      const asked = entry.studentRequest.trim();
      const excerpt = entry.draftExcerpt.trim();
      if (asked) lines.push(`   I asked: ${asked}`);
      if (excerpt) lines.push(`   Draft excerpt: ${excerpt}`);
      if (entry.quotedPhrase.trim()) lines.push(`   Phrase discussed: “${entry.quotedPhrase.trim()}”`);
    }
    if (entry.includeResponse && entry.response.trim()) {
      lines.push(`   Tutor response: ${entry.response.trim()}`);
      (entry.points ?? []).forEach((point, index) => {
        const place = point.phrase ? `“${point.phrase}” ` : "";
        lines.push(`   Suggestion ${index + 1} from the tutor: ${place}${point.reason}`);
        if (point.suggestion) {
          lines.push(`      ${point.kind === "add" ? "Words it proposed adding" : "Wording it proposed instead"}: “${point.suggestion}”`);
        }
      });
      if (entry.ruling?.trim()) lines.push(`   Whether the tutor was allowed to answer: ${entry.ruling.trim()}`);
      if (entry.rulingVerdict === "true") lines.push("   I chose not to see an answer.");
      if (entry.rulingVerdict === "false") lines.push("   I chose to see the answer anyway, and the restriction was lifted.");
      if (entry.nextAction.trim()) lines.push(`   Next action offered: ${entry.nextAction.trim()}`);
    }
    if (entry.includeNote && hasSuggestions(entry)) {
      (entry.points ?? []).forEach((point, index) => {
        const note = pointNote(point);
        const decision = point.disposition ? DECISION_LABEL[point.disposition] : "Not marked yet";
        const placed = point.applied ? ", put into my page as the tutor worded it" : "";
        lines.push(`   What I decided about suggestion ${index + 1}: ${decision}${placed}${note ? `. ${note}` : ""}`);
      });
      if (entry.changeNote.trim()) lines.push(`   Note: ${entry.changeNote.trim()}`);
    } else if (entry.includeNote) {
      const decision = entry.disposition
        ? entry.disposition === "unused"
          ? "Didn’t use"
          : entry.disposition === "adapted"
            ? "Adapted"
            : "Used"
        : "Not marked yet";
      lines.push(`   What I decided: ${decision}`);
      if (entry.changeNote.trim()) lines.push(`   Note: ${entry.changeNote.trim()}`);
    }
    if (entry.includeRevision) {
      if (entry.beforeText.trim()) lines.push(`   Before: ${entry.beforeText.trim()}`);
      if (entry.afterText.trim()) lines.push(`   After: ${entry.afterText.trim()}`);
    }
    lines.push("");
  });
  return lines.join("\n").trimEnd();
}
