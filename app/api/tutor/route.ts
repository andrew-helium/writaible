import { geminiEndpoint, geminiModel, geminiRequest, geminiResponseText } from "@/lib/gemini";
import { offlineTutor, type TutorContext, type TutorFeedback } from "@/lib/offline-tutor";
import { allowRate } from "@/lib/rate-limit";
import { DEFAULT_TUTOR_ALLOWANCE, STEPS, TUTOR_FUNCTIONS, type StepKey, type TutorAllowance, type TutorFunctionId } from "@/lib/types";
import { exactPhrase, clip } from "@/lib/text";
import { parseModelJson, sanitizeFeedback, tutorMessages } from "@/lib/tutor-prompt";
import { effectiveAllowance, requestFunction, tutorDecision } from "@/lib/tutor-allowance";
import type { WriterNote } from "@/lib/writer-guidance";

const NO_STORE = { "Cache-Control": "private, no-store" };
const MODEL = geminiModel(process.env.GEMINI_MODEL);

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

function asString(value: unknown, max: number) {
  return typeof value === "string" ? clip(value, max) : "";
}

function readContext(body: unknown): TutorContext | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  if (!STEPS.includes(raw.step as StepKey)) return null;
  const sources = Array.isArray(raw.sources) ? raw.sources.slice(0, 20) : [];
  return {
    step: raw.step as StepKey,
    helpKind: asString(raw.helpKind, 40),
    studentRequest: asString(raw.studentRequest, 1200),
    selection: asString(raw.selection, 500),
    assignmentPrompt: asString(raw.assignmentPrompt, 2500),
    researchQuestion: asString(raw.researchQuestion, 800),
    writingFor: asString(raw.writingFor, 400),
    helpOn: asString(raw.helpOn, 400),
    claim: asString(raw.claim, 800),
    sourceNotes: asString(raw.sourceNotes, 4000),
    sources: sources.map((source) => {
      const item = source && typeof source === "object" ? (source as Record<string, unknown>) : {};
      return {
        title: asString(item.title, 300),
        authors: asString(item.authors, 300),
        year: asString(item.year, 20),
        abstract: asString(item.abstract, 500),
        notes: asString(item.notes, 400),
        kind: asString(item.kind, 40),
      };
    }),
    draft: asString(raw.draft, 12000),
    outline: Array.isArray(raw.outline)
      ? raw.outline.filter((item): item is string => typeof item === "string").slice(0, 30).map((item) => clip(item, 160))
      : [],
    style: asString(raw.style, 20) || "MLA",
    instructorFeedback: asString(raw.instructorFeedback, 1500),
    revisionPriority: asString(raw.revisionPriority, 300),
    revisionPass: raw.revisionPass === "sentences" ? "sentences" : "argument",
    sectionTitle: asString(raw.sectionTitle, 160),
    unmatchedCitations: Array.isArray(raw.unmatchedCitations)
      ? raw.unmatchedCitations.filter((item): item is string => typeof item === "string").slice(0, 20).map((item) => clip(item, 80))
      : [],
    missingCitationNotes: Array.isArray(raw.missingCitationNotes)
      ? raw.missingCitationNotes.filter((item): item is string => typeof item === "string").slice(0, 20).map((item) => clip(item, 240))
      : [],
    allowed: readAllowance(raw.allowed),
    bypass: readBypass(raw.bypass),
    rulingNote: "",
    writerNotes: readNotes(raw.writerNotes),
  };
}

function readBypass(value: unknown): TutorFunctionId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TutorFunctionId => TUTOR_FUNCTIONS.some((fn) => fn.id === item));
}

function readAllowance(value: unknown): TutorAllowance {
  const raw = value && typeof value === "object" ? (value as Partial<TutorAllowance>) : {};
  return {
    surface: raw.surface ?? DEFAULT_TUTOR_ALLOWANCE.surface,
    structural: raw.structural === true,
    idea: raw.idea === true,
    reasoning: raw.reasoning === true,
  };
}

function readNotes(value: unknown): WriterNote[] {
  if (!Array.isArray(value)) return [];
  const notes: WriterNote[] = [];
  for (const item of value.slice(0, 8)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as { text?: unknown; disposition?: unknown };
    const text = asString(raw.text, 400);
    if (!text) continue;
    const disposition =
      raw.disposition === "used" || raw.disposition === "adapted" || raw.disposition === "unused" ? raw.disposition : "";
    notes.push({ text, disposition });
  }
  return notes;
}

async function geminiTutor(ctx: TutorContext, apiKey: string): Promise<TutorFeedback | "busy" | "refused" | "failed"> {
  const messages = tutorMessages(ctx);
  try {
    const response = await fetch(geminiEndpoint(MODEL), {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(geminiRequest(messages.system, messages.user)),
      signal: AbortSignal.timeout(25000),
    });
    if (response.status === 429 || response.status === 503) return "busy";
    if (response.status === 401 || response.status === 403) return "refused";
    if (!response.ok) return "failed";
    const payload: unknown = await response.json();
    const feedback = sanitizeFeedback(parseModelJson(geminiResponseText(payload)), ctx.draft);
    return feedback ?? "failed";
  } catch {
    return "failed";
  }
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return json({ ok: false, error: "This request was refused.", retry: false }, 403);
  }

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return json({ ok: false, error: "The tutor could not read that request. Your draft is unchanged.", retry: true }, 400);
  }
  if (raw.length > 80_000) {
    return json(
      { ok: false, error: "That page is too long to send at once. Select a passage and try again. Your draft is unchanged.", retry: true },
      413,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "The tutor could not read that request. Your draft is unchanged.", retry: true }, 400);
  }
  const ctx = readContext(parsed);
  if (!ctx) {
    return json({ ok: false, error: "The tutor needs a writing step. Your draft is unchanged.", retry: true }, 400);
  }

  const decision = tutorDecision(ctx.allowed, ctx.bypass, requestFunction(ctx.step, ctx.helpKind, ctx.revisionPass));
  if (!decision.accepted) {
    const phrase = exactPhrase(ctx.draft, ctx.selection);
    return json({
      ok: true,
      source: "offline",
      notice: "The tutor declined this because of the functions in Settings. If that reason is not true, say so and the restriction lifts.",
      feedback: {
        label: "Not this help",
        quotedPhrase: phrase && ctx.draft.includes(phrase) ? phrase : "",
        feedback: decision.reason,
        why: decision.reason,
        nextAction: "If this reason is not true, say so. That lifts the restriction for this kind of help.",
        ruling: decision.reason,
        rulingAccepted: false,
        rulingFunction: decision.functionId,
      },
    });
  }

  const answering = {
    ...ctx,
    allowed: effectiveAllowance(ctx.allowed, ctx.bypass),
    rulingNote: decision.reason,
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    if (!allowRate("offline", 80, 10 * 60 * 1000)) {
      return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
    }
    const feedback = offlineTutor(answering);
    return json({
      ok: true,
      source: "offline",
      notice: "Built-in tutor. This page stayed on this device, and the note is saved in your AI use log.",
      feedback: {
        ...feedback,
        ruling: decision.reason,
        rulingAccepted: true,
        rulingFunction: decision.functionId,
      },
    });
  }

  if (!allowRate("gemini:local", 12, 10 * 60 * 1000) || !allowRate("gemini-all", 40, 10 * 60 * 1000)) {
    return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
  }

  const result = await geminiTutor(answering, apiKey);
  if (result === "busy") {
    return json({ ok: false, error: "Gemini is busy. Your draft is unchanged.", retry: true }, 429);
  }
  if (result === "refused") {
    return json({ ok: false, error: "Gemini refused the key. Your draft is unchanged.", retry: true }, 502);
  }
  if (result === "failed") {
    return json({ ok: false, error: "Gemini didn’t respond. Your draft is unchanged.", retry: true }, 502);
  }
  return json({
    ok: true,
    source: "gemini",
    notice: "",
    feedback: { ...result, ruling: decision.reason, rulingAccepted: true, rulingFunction: decision.functionId },
  });
}
