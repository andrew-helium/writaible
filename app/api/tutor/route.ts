import { getIdentity } from "../../../cursor/identity";
import { offlineTutor, type TutorContext, type TutorFeedback } from "@/lib/offline-tutor";
import { allowRate } from "@/lib/rate-limit";
import { STEPS, type StepKey } from "@/lib/types";
import { clip } from "@/lib/text";
import { parseModelJson, sanitizeFeedback, tutorMessages } from "@/lib/tutor-prompt";

const NO_STORE = { "Cache-Control": "private, no-store" };
const MODEL = process.env.LOVABLE_MODEL || "google/gemini-2.5-flash";
const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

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
  };
}

function messageText(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const content = (payload as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message
    ?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
      return "";
    })
    .join("");
}

async function lovableTutor(ctx: TutorContext, apiKey: string): Promise<TutorFeedback | "busy" | "credits" | "failed"> {
  const messages = tutorMessages(ctx);
  try {
    const response = await fetch(GATEWAY, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 700,
        messages: [
          { role: "system", content: messages.system },
          { role: "user", content: messages.user },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (response.status === 429) return "busy";
    if (response.status === 402) return "credits";
    if (!response.ok) return "failed";
    const payload: unknown = await response.json();
    const feedback = sanitizeFeedback(parseModelJson(messageText(payload)), ctx.draft);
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

  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) {
    if (!allowRate("offline", 80, 10 * 60 * 1000)) {
      return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
    }
    return json({
      ok: true,
      source: "offline",
      notice:
        "This is an on-device prompt. The Lovable tutor is not connected, so this page was not sent to a model. The note is still saved in your AI use log.",
      feedback: offlineTutor(ctx),
    });
  }

  const identity = await getIdentity(request);
  if (!identity.verified) {
    if (!allowRate("offline-unsigned", 80, 10 * 60 * 1000)) {
      return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
    }
    return json({
      ok: true,
      source: "offline",
      notice:
        "This is an on-device prompt. The connected tutor runs for a signed-in session, and this one is not. Nothing was sent to a model.",
      feedback: offlineTutor(ctx),
    });
  }

  if (!allowRate(`lovable:${identity.sub}`, 12, 10 * 60 * 1000) || !allowRate("lovable-all", 40, 10 * 60 * 1000)) {
    return json({ ok: false, error: "The tutor is busy. Wait a moment and try again. Your draft is unchanged.", retry: true }, 429);
  }

  const result = await lovableTutor(ctx, apiKey);
  if (result === "busy") {
    return json({ ok: false, error: "The tutor is busy. Your draft is unchanged.", retry: true }, 429);
  }
  if (result === "credits") {
    return json({ ok: false, error: "The tutor has no credits left. Your draft is unchanged.", retry: true }, 402);
  }
  if (result === "failed") {
    return json({ ok: false, error: "The tutor didn’t respond. Your draft is unchanged.", retry: true }, 502);
  }
  return json({ ok: true, source: "lovable", notice: "", feedback: result });
}
