export function createId(prefix: string) {
  const bytes = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return `${prefix}_${bytes}`;
}

export function countWords(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${formatted} ET`;
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function highlightHtml(value: string, phrase: string) {
  const safePhrase = phrase.trim();
  if (!safePhrase || !value.includes(safePhrase)) {
    return escapeHtml(value);
  }
  const index = value.indexOf(safePhrase);
  const before = escapeHtml(value.slice(0, index));
  const mid = escapeHtml(value.slice(index, index + safePhrase.length));
  const after = escapeHtml(value.slice(index + safePhrase.length));
  return `${before}<mark>${mid}</mark>${after}`;
}

export function excerpt(text: string, max = 280) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function firstSentence(text: string, max = 140) {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^[\s\S]{12,160}?[.?!](?=\s|$)/);
  if (match && trimmed.includes(match[0]) && match[0].length <= max) return match[0];
  const slice = trimmed.slice(0, Math.min(max, trimmed.length));
  return trimmed.includes(slice) ? slice : "";
}

export function exactPhrase(draft: string, selection: string) {
  const selected = selection.trim();
  if (selected && draft.includes(selected)) {
    return selected.length > 160 ? selected.slice(0, 160) : selected;
  }
  return firstSentence(draft, 140);
}

export function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

export function clip(value: string, max: number) {
  if (value.length <= max) return value;
  return value.slice(0, max);
}
