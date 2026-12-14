import { docxToText } from "@/lib/docx";
import { geminiGenerate, geminiRequest } from "@/lib/gemini";
import { allowGemini, allowRate, visitorId } from "@/lib/rate-limit";
import {
  STRUCTURE_MIN_WORDS,
  STRUCTURE_TEXT_LIMIT,
  offlineStructure,
  sanitizeStructure,
  structureMessages,
  type StructureResult,
} from "@/lib/structure";
import { countWords } from "@/lib/text";
import { parseModelJson } from "@/lib/tutor-prompt";

const NO_STORE = { "Cache-Control": "private, no-store" };
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const WINDOW = 10 * 60 * 1000;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

function fail(error: string, status: number) {
  return json({ ok: false, error }, status);
}

async function geminiStructure(
  text: string | null,
  pdf: string | null,
  apiKey: string,
): Promise<StructureResult | "busy" | "refused" | "failed"> {
  const messages = structureMessages(text);
  const body = geminiRequest(messages.system, messages.user);
  const parts: Record<string, unknown>[] = [...body.contents[0].parts];
  if (pdf) parts.unshift({ inlineData: { mimeType: "application/pdf", data: pdf } });
  const reply = await geminiGenerate(
    apiKey,
    { ...body, contents: [{ role: "user", parts }] },
    { model: process.env.GEMINI_MODEL, totalMs: 60000, attemptMs: 40000 },
  );
  if (!reply.ok) return reply.reason;
  return sanitizeStructure(parseModelJson(reply.text), text) ?? "failed";
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail("This request was refused.", 403);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_FILE_BYTES + 200_000) return fail("That file is too large. The limit is 4 MB.", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("That upload could not be read.", 400);
  }

  const file = form.get("file");
  const pasted = form.get("text");
  let text: string | null = typeof pasted === "string" ? pasted : "";
  let pdf: string | null = null;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) return fail("That file is too large. The limit is 4 MB.", 413);
    const name = file.name.toLowerCase();
    if (name.endsWith(".docx")) {
      const extracted = docxToText(Buffer.from(await file.arrayBuffer()));
      if (extracted === null) return fail("That Word file could not be opened. Try pasting the text instead.", 400);
      text = extracted;
    } else if (name.endsWith(".pdf") || file.type === "application/pdf") {
      pdf = Buffer.from(await file.arrayBuffer()).toString("base64");
      text = null;
    } else if (/\.(txt|md|markdown)$/.test(name) || file.type.startsWith("text/")) {
      text = await file.text();
    } else {
      return fail("That file type is not supported. Upload a .docx, .pdf, .txt, or .md file, or paste the text.", 400);
    }
  }

  let truncated = false;
  if (text !== null) {
    if (countWords(text) < STRUCTURE_MIN_WORDS) {
      return fail(`There is not enough text to outline. The piece needs at least ${STRUCTURE_MIN_WORDS} words.`, 400);
    }
    if (text.length > STRUCTURE_TEXT_LIMIT) {
      text = text.slice(0, STRUCTURE_TEXT_LIMIT);
      truncated = true;
    }
  }
  const lengthNote = truncated ? " The piece is long, so only the first part was read." : "";

  const visitor = visitorId(request);
  const offline = (text: string, notice: string) => {
    if (!allowRate(`structure-offline:${visitor}`, 60, WINDOW)) return fail("Too many requests. Wait a moment and try again.", 429);
    const result = offlineStructure(text);
    if (!result) return fail("The built-in reader could not find paragraphs to outline in that piece.", 400);
    return json({ ok: true, source: "offline", notice: `${notice}${lengthNote}`, result });
  };
  const builtIn = "Built-in reader. It goes by headings and paragraph breaks and does not read for meaning. The piece stayed on this device.";

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    if (text === null) {
      return fail("The built-in reader cannot open PDFs. Paste the text, upload a Word file, or add a Gemini API key in Settings.", 400);
    }
    return offline(text, builtIn);
  }

  if (!allowGemini("structure", visitor)) {
    if (text === null) {
      return fail("You have reached the limit for Gemini outlines for now. Paste the text or upload a Word file, and the built-in reader will outline it.", 429);
    }
    return offline(text, `You have reached the limit for Gemini outlines for now, so the built-in reader outlined it. ${builtIn}`);
  }
  const result = await geminiStructure(text, pdf, apiKey);
  if (result === "busy") {
    // Every Gemini model is at its limit (on the free plan, usually the day's allowance) or overloaded.
    if (text === null) return fail("Gemini is at its limit for now. Paste the text or upload a Word file, and the built-in reader will outline it.", 429);
    return offline(text, `Gemini is at its limit for now, so the built-in reader outlined it. ${builtIn}`);
  }
  if (result === "refused") return fail("Gemini refused the key. Check it in Settings.", 502);
  if (result === "failed") return fail("Gemini didn’t return an outline. Try again.", 502);
  return json({
    ok: true,
    source: "gemini",
    notice: `Outlined by Gemini. It can misread a piece, so check the outline against the text.${lengthNote}`,
    result,
  });
}
