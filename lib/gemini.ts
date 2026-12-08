const DEFAULT_MODEL = "gemini-2.5-flash";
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

export function geminiRequest(system: string, user: string) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 4096,
      responseMimeType: "application/json",
    },
  };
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
