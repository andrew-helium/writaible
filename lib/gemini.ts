/**
 * The models tried, quickest dependable one first. A writer waiting on the tutor is better served by
 * a good answer in a few seconds than a slightly better one that often does not come.
 *
 * Measured on this app's tutor questions with a free key (December 2026): gemini-3.1-flash-lite
 * answered every time, in 3 to 15 seconds. gemini-3.5-flash-lite is as quick but was often
 * overloaded. Its alias is next, so the list still works when Google retires a lite model. The more
 * capable gemini-4-hydrogen is last: the free tier allows it 20 requests a day, it takes 10 to 20
 * seconds, and it is often overloaded. Left out because they did not answer in time, or at all:
 * gemini-3.8-flash, gemini-3.6-flash, gemini-3-flash-preview.
 */
const MODEL_CHAIN = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-4-hydrogen"];
const DEFAULT_MODEL = MODEL_CHAIN[0];
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export function looksLikeGeminiKey(value: string) {
  return /^[A-Za-z0-9._-]{20,200}$/.test(value);
}

export function geminiModel(value: string | undefined) {
  const model = (value ?? "").trim();
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(model)) return model;
  return DEFAULT_MODEL;
}

export function geminiEndpoint(model: string) {
  return `${ENDPOINT}/${geminiModel(model)}:generateContent`;
}

/** The chosen model, then the rest of the list to fall back to, in the order they are tried. */
export function geminiModels(value: string | undefined) {
  const model = geminiModel(value);
  return [model, ...MODEL_CHAIN.filter((other) => other !== model)];
}

export interface GeminiBody {
  systemInstruction: { parts: { text: string }[] };
  contents: { role: string; parts: Record<string, unknown>[] }[];
  generationConfig: Record<string, unknown>;
}

/** A request for a JSON reply. `schema` is the shape the reply must have, in Gemini's schema format. */
export function geminiRequest(system: string, user: string, schema?: Record<string, unknown>): GeminiBody {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      // A short think keeps the reply inside the time a writer will wait for it.
      thinkingConfig: { thinkingLevel: "low" },
      ...(schema ? { responseSchema: schema } : {}),
    },
  };
}

/** The same request without the settings an older model may not accept. */
function plainRequest(body: GeminiBody): GeminiBody {
  const config = { ...body.generationConfig };
  delete config.thinkingConfig;
  delete config.responseSchema;
  return { ...body, generationConfig: config };
}

export type GeminiOutcome =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: "busy" | "refused" | "failed" };

/**
 * Sends a request and returns the reply text. A model that is retired, overloaded, too slow, or at
 * its rate limit is skipped for the next one, and a model that rejects the newer settings is asked
 * again without them. The first model is asked a second time when it hangs or is overloaded, since
 * that usually clears at once and it is the quickest. `model` in the reply is the one that answered.
 */
export async function geminiGenerate(
  apiKey: string,
  body: GeminiBody,
  options: { model?: string; totalMs: number; attemptMs: number; fetcher?: typeof fetch },
): Promise<GeminiOutcome> {
  const send = options.fetcher ?? fetch;
  const deadline = Date.now() + options.totalMs;
  let busy = false;
  for (const [index, model] of geminiModels(options.model).entries()) {
    let attempt = body;
    let again = index === 0 ? 1 : 0;
    for (;;) {
      const left = deadline - Date.now();
      if (left < 1500) return { ok: false, reason: busy ? "busy" : "failed" };
      let response: Response;
      try {
        response = await send(geminiEndpoint(model), {
          method: "POST",
          headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
          body: JSON.stringify(attempt),
          signal: AbortSignal.timeout(Math.min(left, options.attemptMs)),
        });
      } catch {
        if (again > 0) {
          again -= 1;
          continue;
        }
        break;
      }
      if (response.status === 401 || response.status === 403) return { ok: false, reason: "refused" };
      if (response.status === 400 && attempt === body) {
        attempt = plainRequest(body);
        continue;
      }
      // Each model has its own allowance, so one at its limit (429) does not stop the next from answering.
      if (response.status === 429 || response.status === 503) busy = true;
      if (response.status === 503 && again > 0) {
        again -= 1;
        continue;
      }
      if (!response.ok) break;
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        break;
      }
      const text = geminiResponseText(payload);
      if (text) return { ok: true, text, model };
      break;
    }
  }
  return { ok: false, reason: busy ? "busy" : "failed" };
}

export function geminiResponseText(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return "";
  const first = candidates.find((candidate) => candidate && typeof candidate === "object");
  if (!first || typeof first !== "object") return "";
  const parts = (first as { content?: { parts?: unknown } }).content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      const item = part as { text?: unknown; thought?: unknown };
      if (item.thought === true) return "";
      return typeof item.text === "string" ? item.text : "";
    })
    .join("");
}
