import { geminiGenerate, geminiModel, geminiRequest } from "@/lib/gemini";
import { offlineTutor, type TutorContext, type TutorFeedback } from "@/lib/offline-tutor";
import { allowGemini, allowRate, visitorId } from "@/lib/rate-limit";
import { DEFAULT_TUTOR_ALLOWANCE, STEPS, TUTOR_FUNCTIONS, type StepKey, type TutorAllowance, type TutorFunctionId } from "@/lib/types";
import { exactPhrase, clip } from "@/lib/text";
import { TUTOR_SCHEMA, knownMaterials, parseModelJson, sanitizeFeedback, tutorMessages } from "@/lib/tutor-prompt";
import { effectiveAllowance, requestFunction, tutorDecision, unansweredTitle } from "@/lib/tutor-allowance";
import type { WriterNote } from "@/lib/writer-guidance";

const NO_STORE = { "Cache-Control": "private, no-store" };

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
    revisionPriority: asString(raw.revisionPriority, 300),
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

async function geminiTutor(
  ctx: TutorContext,
  apiKey: string,
): Promise<{ feedback: TutorFeedback; model: string } | "busy" | "refused" | "failed"> {
  const messages = tutorMessages(ctx);
  const reply = await geminiGenerate(apiKey, geminiRequest(messages.system, messages.user, TUTOR_SCHEMA), {
    model: process.env.GEMINI_MODEL,
    // The quick models nearly always answer in under 10 seconds. A try that takes longer has hung, and is made again.
    totalMs: 40000,
    attemptMs: 12000,
  });
  if (!reply.ok) return reply.reason;
  const feedback = sanitizeFeedback(parseModelJson(reply.text), ctx.draft, ctx.allowed, {
    // On the outline step the headings are the page, so words may be proposed for them.
    headings: ctx.step === "outline" ? [] : ctx.outline,
    known: knownMaterials(ctx),
    // "Help me get started on this section without writing it for me."
    maxWords: ctx.step === "draft" && ctx.helpKind === "start" ? 12 : undefined,
  });
  return feedback ? { feedback, model: reply.model } : "failed";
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

  const decision = tutorDecision(ctx.allowed, ctx.bypass, requestFunction(ctx.step, ctx.helpKind));
  if (!decision.accepted) {
    const phrase = exactPhrase(ctx.draft, ctx.selection);
    return json({
      ok: true,
      source: "offline",
      notice: "The tutor did not answer because of the functions allowed in Settings.",
      feedback: {
        label: unansweredTitle(ctx.step, ctx.helpKind),
        quotedPhrase: phrase && ctx.draft.includes(phrase) ? phrase : "",
        feedback: decision.reason,
        why: decision.reason,
        nextAction: "Choose Yes to see an answer anyway.",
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

  const visitor = visitorId(request);
  const offline = (notice: string) => {
    if (!allowRate(`offline:${visitor}`, 80, 10 * 60 * 1000)) {
      return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
    }
    const feedback = offlineTutor(answering);
    return json({
      ok: true,
      source: "offline",
      notice,
      feedback: {
        ...feedback,
        ruling: decision.reason,
        rulingAccepted: true,
        rulingFunction: decision.functionId,
      },
    });
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return offline("Built-in tutor. This page stayed on this device, and the note is saved in your AI use log.");
  }

  if (!allowGemini("tutor", visitor)) {
    return offline(
      "You have reached the limit for Gemini questions for now, so the built-in tutor answered. This page stayed on this device. Gemini answers again later.",
    );
  }

  const result = await geminiTutor(answering, apiKey);
  if (result === "busy") {
    // Every Gemini model is at its limit (on the free plan, usually the day's allowance) or overloaded.
    return offline(
      "Gemini is at its limit for now, so the built-in tutor answered. This page stayed on this device. Gemini answers again later.",
    );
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
    // Say so when the first-choice model was unavailable and an older one answered.
    notice: result.model === geminiModel(process.env.GEMINI_MODEL) ? "" : `Answered by another Gemini model (${result.model}), because the usual one was at its limit or unavailable.`,
    feedback: { ...result.feedback, ruling: decision.reason, rulingAccepted: true, rulingFunction: decision.functionId },
  });
}
