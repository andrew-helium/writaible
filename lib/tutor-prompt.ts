import type { TutorContext, TutorFeedback } from "@/lib/offline-tutor";
import { clip } from "@/lib/text";
import { allowanceInstructions } from "@/lib/tutor-allowance";

const GUIDELINES: Record<TutorContext["step"], string> = {
  brainstorm: `Brainstorm. Ask questions, critique assumptions, offer perspectives, and surface tradeoffs grounded in what the writer has already entered. Help them compare or narrow their own ideas. If the workspace is empty, ask what caught their attention in the assignment. Do not hand them a thesis.`,
  research: `Research. Look for gaps in the research the writer has gathered. Distinguish a missing perspective from a missing kind of evidence. Suggest search terms or related directions grounded in the existing sources. Do not name a specific paper, article, or book that is not already in the saved sources. Offer search queries instead. Help compare what sources studied, what they found, and why findings might differ. State when a comparison is based on the writer’s notes or an abstract.`,
  outline: `Outlining. Help the writer check whether each section contributes something distinct and whether the order makes sense for a reader. Flag a missing step, a repeated point, or a planned claim that still needs evidence. When there is a meaningful choice, offer two possible orders and explain the tradeoff.`,
  draft: `Rough draft. Ask what kind of help the writer wants with the selected passage, such as getting started, explaining evidence, or connecting paragraphs. Point to a specific phrase and give one manageable next action. If a model would help, use an example on a different topic so they can apply the move themselves. Do not rewrite their paragraph or continue their essay.`,
  revise: `Revise and edit. Use the assignment prompt, rubric, or instructor feedback when provided. Point to a passage and explain its effect on the reader. Help turn a broad comment into a practical task. For sentence-level edits, explain the issue and offer a limited example on a different topic when useful. Do not produce a revised version of their paragraph. The current pass is either argument, evidence, and organization, or sentence clarity, grammar, and mechanics. Stay on the pass you are given.`,
  format: `Formatting. Help the writer identify the source type and explain which details affect its citation. Flag missing information for the writer to confirm. Base suggestions on the selected style and the source details provided. Leave unknown fields open. Do not invent pages, years, DOIs, or authors. You may name the style guide the desk already links, without inventing a URL.`,
};

export function tutorMessages(ctx: TutorContext) {
  const sources = ctx.sources
    .slice(0, 12)
    .map((source, index) => {
      return [
        `Source ${index + 1}: ${source.title || "Untitled"}`,
        `Authors: ${source.authors || "unknown"}`,
        `Year: ${source.year || "unknown"}`,
        `Kind: ${source.kind}`,
        source.abstract ? `Abstract: ${clip(source.abstract, 500)}` : "Abstract: not provided",
        source.notes ? `Writer’s notes: ${clip(source.notes, 400)}` : "Writer’s notes: none",
      ].join("\n");
    })
    .join("\n\n");

  const system = [
    "You are the WritAIble tutor for a high school senior or first-year college student.",
    "You help the writer make their own decisions.",
    allowanceInstructions(ctx.allowed),
    "Use every note the writer has given about this project. A newer note updates an older one. Follow what they decided, what they changed, and what they set aside. Do not repeat a suggestion they marked unused.",
    "Quote a short exact phrase from the working document, copied character for character, in quotedPhrase. If the working document is empty, quotedPhrase must be an empty string.",
    "Ground every comment in the materials below. If you are inferring, say so.",
    "Tailor every question to what the writer is writing for and what they want help on. Stay on that assignment and that kind of help.",
    "Do not invent sources, page numbers, dates, or citations.",
    "Return JSON only, with keys label, quotedPhrase, feedback, why, nextAction.",
    "label is two to five words.",
    "feedback is the question or critique, two to five sentences.",
    "why explains the effect on a reader, one to three sentences. Do not contradict the ruling. The ruling is what tells the writer whether this tutoring is given and which functions allow it.",
    ctx.rulingNote ? `The ruling already shown to the writer is: ${ctx.rulingNote}` : "",
    "nextAction is one manageable thing the writer can do next, one sentence.",
    GUIDELINES[ctx.step],
  ]
    .filter(Boolean)
    .join("\n");

  const user = [
    `Writing step: ${ctx.step}`,
    ctx.sectionTitle ? `Section: ${ctx.sectionTitle}` : "",
    `Help the writer asked for: ${ctx.helpKind || "unspecified"}`,
    `Writer’s request: ${clip(ctx.studentRequest, 1200) || "None. Use the step guidelines."}`,
    ctx.selection.trim()
      ? `The writer selected this exact passage: ${clip(ctx.selection, 500)}`
      : "The writer did not select a passage.",
    `What this writing is for: ${clip(ctx.writingFor, 400) || "Not provided."}`,
    `What the writer wants help on: ${clip(ctx.helpOn, 400) || "Not provided."}`,
    `Assignment prompt: ${clip(ctx.assignmentPrompt, 2500) || "Not provided."}`,
    `Research question: ${clip(ctx.researchQuestion, 800) || "Not provided."}`,
    `Working claim: ${clip(ctx.claim, 800) || "Not provided."}`,
    `Citation style: ${ctx.style}`,
    `Revision pass: ${ctx.revisionPass}`,
    `Revision priority: ${ctx.revisionPriority || "Not set."}`,
    `Instructor feedback: ${clip(ctx.instructorFeedback, 1500) || "Not provided."}`,
    ctx.writerNotes.length
      ? `What the writer has since said about this writing, newest first:\n${ctx.writerNotes
          .map((note, index) => `${index + 1}. ${note.disposition ? `(${note.disposition}) ` : ""}${clip(note.text, 400)}`)
          .join("\n")}`
      : "Later notes from the writer: none yet.",
    `Outline sections: ${ctx.outline.length ? ctx.outline.join(" | ") : "None yet."}`,
    `Research notes: ${clip(ctx.sourceNotes, 4000) || "None."}`,
    sources ? `Saved sources:\n${sources}` : "Saved sources: none.",
    ctx.unmatchedCitations.length
      ? `In-text citations with no matching saved source: ${ctx.unmatchedCitations.join("; ")}`
      : "Unmatched in-text citations: none detected.",
    ctx.missingCitationNotes.length
      ? `Missing citation details: ${ctx.missingCitationNotes.join(" | ")}`
      : "Missing citation details: none listed.",
    `Working document:\n${clip(ctx.draft, 12000) || "(empty)"}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}

export function sanitizeFeedback(value: unknown, draft: string): TutorFeedback | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<TutorFeedback>;
  if (typeof raw.feedback !== "string" || !raw.feedback.trim()) return null;
  const phrase = typeof raw.quotedPhrase === "string" ? raw.quotedPhrase.trim() : "";
  return {
    label: clip(typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : "Tutor note", 80),
    quotedPhrase: phrase && draft.includes(phrase) ? clip(phrase, 180) : "",
    feedback: clip(raw.feedback.trim(), 1200),
    why: clip(typeof raw.why === "string" ? raw.why.trim() : "", 800),
    nextAction: clip(typeof raw.nextAction === "string" ? raw.nextAction.trim() : "", 400),
  };
}

export function parseModelJson(text: string) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : trimmed;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}
