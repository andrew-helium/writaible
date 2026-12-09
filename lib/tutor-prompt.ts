import type { TutorContext, TutorFeedback } from "@/lib/offline-tutor";
import { clip, locatePhrase } from "@/lib/text";
import { SUGGESTION_TEXT_LIMIT, isTutorFunction, mayPropose } from "@/lib/suggestions";
import { TUTOR_POINT_LIMIT, type TutorAllowance, type TutorPoint } from "@/lib/types";
import { allowanceInstructions } from "@/lib/tutor-allowance";

const GUIDELINES: Record<TutorContext["step"], string> = {
  brainstorm: `Brainstorm. Ask questions, critique assumptions, offer perspectives, and surface tradeoffs grounded in what the writer has already entered. Help them compare or narrow their own ideas. If the workspace is empty, ask what caught their attention in the assignment. An idea you suggest is one option for them to weigh, not a finished thesis.`,
  research: `Research. Look for gaps in the research the writer has gathered. Distinguish a missing perspective from a missing kind of evidence. Suggest search terms or related directions grounded in the existing sources. Do not name a specific paper, article, or book that is not already in the saved sources. Offer search queries instead. Help compare what sources studied, what they found, and why findings might differ. State when a comparison is based on the writer’s notes or an abstract.`,
  outline: `Outline. Help the writer check whether each section contributes something distinct and whether the order makes sense for a reader. Flag a missing step, a repeated point, or a planned claim that still needs evidence. When there is a meaningful choice, offer two possible orders and explain the tradeoff.`,
  draft: `Rough draft. Ask what kind of help the writer wants with the selected passage, such as getting started, explaining evidence, or connecting paragraphs. Point to a specific phrase and give one manageable next action. If a model would help, use an example on a different topic so they can apply the move themselves. Keep each suggestion to a sentence or two. Do not rewrite a whole paragraph or continue the essay for them.`,
  revise: `Revise and edit. Use the assignment prompt or rubric when provided. Point to a passage and explain its effect on the reader. Help turn a broad comment into a practical task. For sentence-level edits, explain the issue. Suggest revisions one sentence at a time. Do not produce a revised version of a whole paragraph.`,
  format: `Polish and format. Help the writer identify the source type and explain which details affect its citation. Flag missing information for the writer to confirm. Base suggestions on the selected style and the source details provided. Leave unknown fields open. Do not invent pages, years, DOIs, or authors. You may name the style guide the desk already links, without inventing a URL.`,
};

/** What the writer has given the tutor, for checking that a reply's figures come from it. */
export function knownMaterials(ctx: TutorContext) {
  return [
    ctx.studentRequest,
    ctx.selection,
    ctx.writingFor,
    ctx.helpOn,
    ctx.assignmentPrompt,
    ctx.researchQuestion,
    ctx.claim,
    ctx.revisionPriority,
    ctx.sourceNotes,
    ...ctx.outline,
    ...ctx.writerNotes.map((note) => note.text),
    ...ctx.sources.flatMap((source) => [source.title, source.authors, source.year, source.abstract, source.notes]),
    ...ctx.unmatchedCitations,
    ...ctx.missingCitationNotes,
  ].join("\n");
}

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
    "Ground every comment in the materials below. If you are inferring, say so.",
    "The writer answered two questions when they started this project: what the writing is for, and what they want help on. Those answers are given below, and they decide what help is useful here.",
    "The writer's request says what to look at in this reply, and it comes first: the suggestions answer the request. Their two answers say who and what the writing is for, and what kind of help they want overall. Use the answers to choose among the things the request covers, to explain why each matters for that purpose and that reader, and to decide what form the help takes. When the request is open, such as what to work on first, the answers decide what to raise. When the request names one kind of help, such as grammar or citations, at most one suggestion may go beyond it to the help they asked for overall. A problem that is neither gets one sentence of feedback at most, however obvious it is.",
    "Never work against what they asked for. If they want to keep their own ideas or do their own thinking, every problem with a claim, the evidence, or the logic is a point with no proposed words, even when the request is about the argument; only grammar, spelling, and word-choice fixes get proposed words. If they want it shorter, propose cuts and do not add words. If they want the reader to remember something, keep it and make it stand out. If the writing will be read aloud, judge each sentence by how it sounds when spoken.",
    "Show that you used the answers in the advice itself: say what that reader would make of a place, or how a change gives the help they asked for. Do not open by repeating their answers back to them. If an answer is not provided, work from the page, and say so when you are inferring who the reader is.",
    "If the writer’s request asks for something a function that is off would have to produce, say in the first sentence of feedback that you are not giving that part and which function it needs, then give the help that is allowed.",
    "Do not invent sources, page numbers, dates, or citations.",
    "Return JSON only, with keys plan, label, quotedPhrase, feedback, why, nextAction, points, in that order.",
    "plan comes first and is not shown to the writer. Its first sentence names what this request asks you to look at, the help the writer asked for in their two answers, and anything they said they want to keep or do themselves. Its second sentence says what you will therefore suggest in this reply, and what you will leave to them or leave out. Then keep to it in everything after.",
    "label is two to five words.",
    "quotedPhrase is a short exact phrase from the working document, copied character for character: the place your feedback is mostly about. If the working document is empty, quotedPhrase must be an empty string.",
    "feedback is the question or critique, two to five sentences.",
    "why explains the effect on a reader, one to three sentences. Do not list which functions are on or off there. The ruling, shown to the writer separately, already does that, and nothing you write may contradict it.",
    `points is a list of up to four suggestions for the working document, the most important first. Do not fill the list: include a suggestion only when it serves the writer's request and their two answers, and two good ones are better than four. Each one is shown to the writer beside their page with three choices, Use, Adapt, and Don't use, and they decide on each one separately. So every suggestion must stand on its own and must not depend on another being accepted. Each item has phrase, reason, kind, suggestion, and function.`,
    "phrase is the place the suggestion is about, copied character for character from the working document. It sits inside one sentence and is at most 25 words. Choose the few words where the problem is, not the whole paragraph. The place is highlighted on the writer's page.",
    "reason is one or two sentences: what a reader runs into at that place, and what kind of change would help.",
    `kind is "revise", "add", or "point". With "revise", suggestion is new wording that would replace phrase exactly, so the sentence must still read correctly when phrase is swapped for it. With "add", suggestion is new text for the writer to put right after phrase; if the working document is empty, phrase is an empty string and suggestion is something to start from. With "point", you only point at the place, and suggestion is an empty string.`,
    "suggestion is the words you propose, written so the writer could put them in as they are. It is at most two sentences and 50 words. Never propose a whole paragraph. Offer a revise or an add wherever proposed words would help the writer more than a description would, and the function it needs is allowed.",
    `function is the one function the suggestion falls under: "surface" for grammar, spelling, word choice, and clearer wording of what is already there; "structural" for a transition, a topic sentence, or where something belongs; "idea" for a new claim, example, perspective, or detail; "reasoning" for a warrant, a counterargument, an interpretation of evidence, or a step of logic.`,
    "Any suggestion that brings in a claim, example, or solution that is not already on the page is idea, whatever else it does.",
    "A suggestion uses only what is in the working document, the writer's notes, and the saved sources. It never brings in a fact, figure, finding, example, or solution from outside them, and never says what other people, schools, places, or studies did or found unless those materials say so. A sentence such as “others have solved this by …” is made up unless the writer's notes say it. When the argument needs evidence the writer does not have, make it a point and say what to look for.",
    "A revise keeps the writer's meaning and every point the phrase makes, and changes only what the reason names. For a spelling, grammar, or word-choice fix, change as few words as possible and keep the rest as the writer wrote it. Do not claim more than the evidence shows: a word like proves or proven needs evidence that strong.",
    "Never change the author, year, or page in a citation to something the saved source does not show. When a saved source is missing a detail, point at the citation and say what the writer needs to fill in.",
    "Do not propose words for a section heading. You may point at one.",
    "When the writer asks not to have it written for them, give no finished sentences: use a point, or an add that is only a few opening words for them to finish.",
    "When the writer asks you to rewrite a whole paragraph or section, say in the first sentence of feedback that you do not rewrite paragraphs, then give at most one revise for its weakest sentence and points for the rest.",
    "Do not use the names of the four functions in feedback, why, or reason, except to say which one a part you are not giving would need.",
    "Every suggestion follows the function rules above. Give a revise or an add only when its function is allowed. When its function is not allowed, make it a point: name the problem in reason and leave the new wording, claim, or logic to the writer, with suggestion empty. A reason never carries proposed words for a function that is off. Keep to the kind of help asked for.",
    "Places must not overlap. If nothing in the working document calls for a change, points is an empty list.",
    ctx.rulingNote ? `The ruling already shown to the writer is: ${ctx.rulingNote}` : "",
    "nextAction is one manageable thing the writer can do next, one sentence.",
    GUIDELINES[ctx.step],
  ]
    .filter(Boolean)
    .join("\n");

  const helpOn = clip(ctx.helpOn, 400);
  const request = clip(ctx.studentRequest, 300);
  const user = [
    // The two answers come first and are repeated last, so they frame everything between.
    `What this writing is for: ${clip(ctx.writingFor, 400) || "Not provided."}`,
    `What the writer wants help on: ${helpOn || "Not provided."}`,
    `Writing step: ${ctx.step}`,
    ctx.sectionTitle ? `Section: ${ctx.sectionTitle}` : "",
    `Help the writer asked for: ${ctx.helpKind || "unspecified"}`,
    `Writer’s request: ${clip(ctx.studentRequest, 1200) || "None. Use the step guidelines."}`,
    ctx.selection.trim()
      ? `The writer selected this exact passage: ${clip(ctx.selection, 500)}`
      : "The writer did not select a passage.",
    `Assignment prompt: ${clip(ctx.assignmentPrompt, 2500) || "Not provided."}`,
    `Research question: ${clip(ctx.researchQuestion, 800) || "Not provided."}`,
    `Working claim: ${clip(ctx.claim, 800) || "Not provided."}`,
    `Citation style: ${ctx.style}`,
    `Revision priority: ${ctx.revisionPriority || "Not set."}`,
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
    [
      "Before you answer:",
      request ? `The request for this reply: “${request}” The suggestions answer it.` : "",
      helpOn
        ? `Overall, the writer wants help on: “${helpOn}” Among what the request covers, choose what gives that help, in the form they asked for. If the request is open, let this decide what to raise. If the request names one kind of help, at most one suggestion goes beyond it.`
        : "The writer did not say what they want help on overall, so follow their request.",
      "Use only facts that are in the materials above. Propose words for one sentence at a time.",
    ]
      .filter(Boolean)
      .join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}

/** The shape of the reply, in Gemini's schema format. */
export const TUTOR_SCHEMA = {
  type: "OBJECT",
  // The plan is written before the rest, so the reply is made to fit it.
  propertyOrdering: ["plan", "label", "quotedPhrase", "feedback", "why", "nextAction", "points"],
  properties: {
    plan: { type: "STRING" },
    label: { type: "STRING" },
    quotedPhrase: { type: "STRING" },
    feedback: { type: "STRING" },
    why: { type: "STRING" },
    nextAction: { type: "STRING" },
    points: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          phrase: { type: "STRING" },
          reason: { type: "STRING" },
          kind: { type: "STRING", enum: ["revise", "add", "point"] },
          suggestion: { type: "STRING" },
          function: { type: "STRING", enum: ["surface", "structural", "idea", "reasoning"] },
        },
        required: ["phrase", "reason", "kind", "suggestion", "function"],
      },
    },
  },
  required: ["plan", "label", "quotedPhrase", "feedback", "why", "nextAction", "points"],
};

/** What a reply's proposed words are checked against, besides the page itself. */
export interface SuggestionGuard {
  /** Section headings shown in the page. Words are not proposed for a heading. */
  headings?: string[];
  /** Everything the writer has given the tutor. A figure in proposed words has to appear in it. */
  known?: string;
  /** The most words a proposal may have, when the writer asked not to have it written for them. */
  maxWords?: number;
}

function wordsOf(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+(?:[’'][\p{L}]+)?/gu) ?? [];
}

/** Whether new wording replaces most of the words it stands in for, which is more than a grammar or spelling fix. */
function rewrites(phrase: string, suggestion: string) {
  const had = new Set(wordsOf(phrase));
  const now = wordsOf(suggestion);
  return now.length > 6 && now.filter((word) => !had.has(word)).length > now.length / 2;
}

/**
 * Whether new wording drops or changes the year of a citation in the place it replaces, or marks one
 * as undated. The year belongs to the source, so it is the writer's to check and correct.
 */
function changesCitation(phrase: string, suggestion: string) {
  const years = [...phrase.matchAll(/\(([^()]*)\)/g)].flatMap((cite) => cite[1].match(/\b(?:1[5-9]|20)\d{2}[a-z]?\b/g) ?? []);
  if (years.some((year) => !suggestion.includes(year))) return true;
  return /\bn\.\s?d\./i.test(suggestion) && !/\bn\.\s?d\./i.test(phrase);
}

/** A claim about what unnamed others have done or found, such as "other districts have solved this". */
const OTHERS = /\b(?:other|many|some|several|most|numerous)\s+(?:[\w’'-]+\s+){1,3}?(?:have|has)\s+(?:[a-z]+ly\s+)?[a-z]+(?:ed|ne|wn|nd)\b/gi;

/** Whether proposed words say what unnamed others did when nothing the writer gave says so. */
function unsupported(suggestion: string, known: string) {
  const fold = (text: string) => text.toLowerCase().replace(/\s+/g, " ");
  const text = fold(known);
  return (suggestion.match(OTHERS) ?? []).some((claim) => !text.includes(fold(claim)));
}

/** The figures in a text, such as 70, 8:30, and 4.5. */
function figures(text: string) {
  return (text.match(/\d+(?:[.,:]\d+)*/g) ?? []).map((figure) => figure.replace(/,/g, ""));
}

/** Whether a place runs past the end of one sentence into the next. */
function crossesSentences(phrase: string) {
  return /[.!?]["'”’)\]]*\s+["“‘(]?[A-Z]/.test(phrase.replace(/\b(?:[a-z]\.){2,}|\bet al\.|\b(?:Mr|Mrs|Ms|Dr|St|vs|No)\./g, ""));
}

/**
 * Keeps the suggestions whose places really are in the page, as the page words them, in the order
 * they appear. A place that overlaps an earlier one is dropped so each can be marked on its own.
 *
 * Proposed words are kept only for a function in `allowed`; otherwise the suggestion is kept as a
 * place and a reason. With no `allowed`, no proposed words are kept. An addition may have no place,
 * and those come last.
 *
 * Proposed words are also dropped, and the place and reason kept, when they would rewrite more than
 * one sentence, when their place is a section heading, when they bring in a figure the writer never
 * gave or say what unnamed others have done, when they change the year of a citation, or when they
 * are longer than the writer asked for. A
 * "surface" fix that replaces most of the words counts as unlabelled, so it is kept only when every
 * function is allowed. An addition with no place is kept only for an empty page.
 */
export function sanitizePoints(value: unknown, draft: string, allowed?: TutorAllowance, guard: SuggestionGuard = {}): TutorPoint[] {
  if (!Array.isArray(value)) return [];
  const found: { at: number; point: TutorPoint }[] = [];
  const headings = new Set((guard.headings ?? []).map((heading) => heading.trim()).filter(Boolean));
  const materials = guard.known === undefined ? null : `${draft}\n${guard.known}`;
  const known = materials === null ? null : new Set(figures(materials));
  for (const item of value.slice(0, 12)) {
    if (!item || typeof item !== "object" || found.length >= TUTOR_POINT_LIMIT) continue;
    const raw = item as { phrase?: unknown; reason?: unknown; kind?: unknown; suggestion?: unknown; function?: unknown };
    const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
    const phrase = typeof raw.phrase === "string" ? locatePhrase(draft, raw.phrase) : "";
    const fn = isTutorFunction(raw.function) ? raw.function : undefined;
    const kind = raw.kind === "add" ? "add" : raw.kind === "revise" ? "revise" : null;
    let suggestion = kind && typeof raw.suggestion === "string" ? clip(raw.suggestion.trim(), SUGGESTION_TEXT_LIMIT) : "";
    // Rewording most of a place is not a surface fix, whatever it was labelled.
    const needs = fn === "surface" && kind === "revise" && rewrites(phrase, suggestion) ? undefined : fn;
    if (suggestion && !(allowed && mayPropose(allowed, needs))) suggestion = "";
    const placed = phrase.length >= 2 && phrase.length <= 320;
    // An addition with no place is a start for an empty page. On a page with words it needs a place.
    if (kind === "add" && suggestion && !placed && draft.trim()) suggestion = "";
    if (suggestion && guard.maxWords !== undefined && wordsOf(suggestion).length > guard.maxWords) suggestion = "";
    // New wording needs a place to go, and has to differ from what is there.
    if (kind === "revise" && (!placed || suggestion === phrase)) suggestion = "";
    // One sentence at a time: a rewrite of several is the writer's paragraph done for them.
    if (kind === "revise" && suggestion && crossesSentences(phrase)) suggestion = "";
    if (suggestion && placed && headings.has(phrase.trim())) suggestion = "";
    if (kind === "revise" && suggestion && changesCitation(phrase, suggestion)) suggestion = "";
    // A figure that is nowhere in the writer's materials was made up.
    if (suggestion && known && figures(suggestion).some((figure) => !known.has(figure))) suggestion = "";
    if (suggestion && materials !== null && unsupported(suggestion, materials)) suggestion = "";
    if (!reason || (!placed && !(kind === "add" && suggestion))) continue;
    const at = placed ? draft.indexOf(phrase) : -1;
    if (placed && found.some((other) => other.at >= 0 && at < other.at + other.point.phrase.length && other.at < at + phrase.length)) continue;
    const point: TutorPoint = { phrase: placed ? phrase : "", reason: clip(reason, 500) };
    if (suggestion && kind) {
      point.kind = kind;
      point.suggestion = suggestion;
    }
    if (fn) point.function = fn;
    found.push({ at, point });
  }
  return found
    .sort((a, b) => (a.at < 0 ? Number.MAX_SAFE_INTEGER : a.at) - (b.at < 0 ? Number.MAX_SAFE_INTEGER : b.at))
    .map((item) => item.point);
}

export function sanitizeFeedback(value: unknown, draft: string, allowed?: TutorAllowance, guard: SuggestionGuard = {}): TutorFeedback | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<TutorFeedback>;
  if (typeof raw.feedback !== "string" || !raw.feedback.trim()) return null;
  const points = sanitizePoints(raw.points, draft, allowed, guard);
  const phrase = typeof raw.quotedPhrase === "string" ? clip(locatePhrase(draft, raw.quotedPhrase), 180) : "";
  return {
    label: clip(typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : "Tutor note", 80),
    quotedPhrase: phrase && draft.includes(phrase) ? phrase : (points.find((point) => point.phrase)?.phrase ?? ""),
    feedback: clip(raw.feedback.trim(), 1200),
    why: clip(typeof raw.why === "string" ? raw.why.trim() : "", 800),
    nextAction: clip(typeof raw.nextAction === "string" ? raw.nextAction.trim() : "", 400),
    points,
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
