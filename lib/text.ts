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

function foldChar(char: string) {
  if (char === "\u2018" || char === "\u2019" || char === "\u02bc") return "'";
  if (char === "\u201c" || char === "\u201d") return '"';
  if (char === "\u2013" || char === "\u2014") return "-";
  const lower = char.toLowerCase();
  return lower.length === 1 ? lower : char;
}

/** Folds case, quote style, and runs of spaces, keeping where each folded character came from. */
function foldText(text: string) {
  let folded = "";
  const from: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (/\s/.test(char)) {
      if (folded.endsWith(" ")) continue;
      folded += " ";
    } else {
      folded += foldChar(char);
    }
    from.push(index);
  }
  return { folded, from };
}

/**
 * Finds a phrase a tutor quoted in the page and returns it exactly as the page has it, or "" when
 * it is not there. A model often changes a quote mark, a capital, or the spacing when it copies,
 * so those differences are allowed. A match that runs across a line break is refused, because it
 * cannot be marked as one stretch of a paragraph.
 */
export function locatePhrase(draft: string, phrase: string) {
  const needle = phrase.trim();
  if (!needle) return "";
  if (draft.includes(needle)) return needle.includes("\n") ? "" : needle;
  const page = foldText(draft);
  let target = foldText(needle).folded.trim();
  let at = target ? page.folded.indexOf(target) : -1;
  if (at < 0) {
    // Quote marks wrapped around the phrase, or sentence punctuation added to its end.
    target = target.replace(/^["'\s]+/, "").replace(/["'\s.,;:!?]+$/, "");
    at = target.length >= 8 ? page.folded.indexOf(target) : -1;
  }
  if (at < 0) return "";
  const found = draft.slice(page.from[at], page.from[at + target.length - 1] + 1);
  return found.includes("\n") ? "" : found;
}
