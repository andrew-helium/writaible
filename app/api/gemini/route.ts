import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { geminiModel, looksLikeGeminiKey } from "@/lib/gemini";

const NO_STORE = { "Cache-Control": "private, no-store" };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

export async function GET() {
  const key = process.env.GEMINI_API_KEY?.trim() ?? "";
  return json({
    configured: key.length > 0,
    model: geminiModel(process.env.GEMINI_MODEL),
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "This request was refused." }, 403);
  if (process.env.NODE_ENV !== "development") {
    return json({ ok: false, error: "Set GEMINI_API_KEY in the server environment for this deployment." }, 403);
  }

  let apiKey = "";
  try {
    const body = (await request.json()) as { apiKey?: unknown };
    apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  } catch {
    return json({ ok: false, error: "The key could not be read." }, 400);
  }
  if (!looksLikeGeminiKey(apiKey)) {
    return json({ ok: false, error: "That does not look like a Gemini API key." }, 400);
  }

  const file = path.join(process.cwd(), ".env.local");
  try {
    let text = "";
    try {
      text = await readFile(file, "utf8");
    } catch {
      text = "";
    }
    const line = `GEMINI_API_KEY=${apiKey}`;
    const next = /^#?\s*GEMINI_API_KEY=.*$/m.test(text)
      ? text.replace(/^#?\s*GEMINI_API_KEY=.*$/m, line)
      : `${text.trimEnd()}${text.trim() ? "\n" : ""}${line}\n`;
    await writeFile(file, next.endsWith("\n") ? next : `${next}\n`, "utf8");
  } catch {
    return json(
      { ok: false, error: "Could not write .env.local. Create that file, set GEMINI_API_KEY, and restart the dev server." },
      500,
    );
  }

  process.env.GEMINI_API_KEY = apiKey;
  return json({ ok: true, configured: true, model: geminiModel(process.env.GEMINI_MODEL) });
}
