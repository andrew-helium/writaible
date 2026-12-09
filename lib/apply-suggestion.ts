import { saveVersion } from "@/lib/revisions";
import { appendParagraph, looksLikeHtml } from "@/lib/rich-text";
import { escapeHtml } from "@/lib/text";
import type { Disposition, LogEntry, Project, StepKey, TutorPoint } from "@/lib/types";

/**
 * The words of a page, and where each character sits in the page as it is saved. A saved page may
 * be formatted (HTML) or plain. The words are the same ones `plainText` gives, so a phrase the tutor
 * quoted from the page can be found here.
 */
interface PageChars {
  text: string;
  /** For each character of `text`, where it starts and ends in the saved page. */
  spans: [number, number][];
  rich: boolean;
}

const ENTITIES: [string, string][] = [
  ["&nbsp;", " "],
  ["&amp;", "&"],
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#39;", "'"],
];
const BREAK = /^<(br\s*\/?|\/(p|div|h[1-6]|li|tr|blockquote|table))>$/i;

function pageChars(value: string): PageChars {
  if (!looksLikeHtml(value)) {
    return { text: value, spans: Array.from(value, (_, index) => [index, index + 1] as [number, number]), rich: false };
  }
  let text = "";
  const spans: [number, number][] = [];
  let at = 0;
  while (at < value.length) {
    const char = value[at];
    if (char === "<") {
      const close = value.indexOf(">", at);
      if (close > at) {
        const tag = value.slice(at, close + 1);
        const block = /^<(style|script)\b/i.exec(tag);
        if (block) {
          // What is inside is not part of the words.
          const end = value.toLowerCase().indexOf(`</${block[1].toLowerCase()}>`, close);
          at = end < 0 ? value.length : end + block[1].length + 3;
          continue;
        }
        if (BREAK.test(tag)) {
          text += "\n";
          spans.push([close + 1, close + 1]);
        }
        at = close + 1;
        continue;
      }
    }
    if (char === "&") {
      const entity = ENTITIES.find(([name]) => value.startsWith(name, at));
      if (entity) {
        text += entity[1];
        spans.push([at, at + entity[0].length]);
        at += entity[0].length;
        continue;
      }
    }
    text += char;
    spans.push([at, at + 1]);
    at += 1;
  }
  return { text, spans, rich: true };
}

/** Puts `put` where the characters `start` to `end` of the page's words are, keeping any formatting marks between them. */
function splice(value: string, page: PageChars, start: number, end: number, put: string) {
  const words = page.rich ? escapeHtml(put) : put;
  if (start === end) {
    const where = start < page.spans.length ? page.spans[start][0] : value.length;
    return value.slice(0, where) + words + value.slice(where);
  }
  let out = value.slice(0, page.spans[start][0]) + words;
  let last = page.spans[start][1];
  for (let index = start + 1; index < end; index += 1) {
    out += value.slice(last, page.spans[index][0]);
    last = page.spans[index][1];
  }
  return out + value.slice(last);
}

/** Replaces the first place `find` appears in a page with `put`. Null when it is not there. */
export function replaceInPage(value: string, find: string, put: string): string | null {
  if (!find) return null;
  const page = pageChars(value);
  const at = page.text.indexOf(find);
  if (at < 0) return null;
  return splice(value, page, at, at + find.length, put);
}

/** Adds `put` right after the first place `after` appears in a page, with a space where one is needed. */
export function insertInPage(value: string, after: string, put: string): string | null {
  if (!after || !put) return null;
  const page = pageChars(value);
  const at = page.text.indexOf(after);
  if (at < 0) return null;
  const end = at + after.length;
  const next = page.text[end];
  const lead = /\s$/.test(after) || /^[\s.,;:!?)]/.test(put) ? "" : " ";
  const trail = next !== undefined && !/[\s.,;:!?)]/.test(next) && !/\s$/.test(put) ? " " : "";
  // After the last character of the place, so the addition takes that character's formatting.
  const where = page.spans[end - 1][1];
  const words = `${lead}${put}${trail}`;
  return value.slice(0, where) + (page.rich ? escapeHtml(words) : words) + value.slice(where);
}

/** Takes the first place `find` appears out of a page, with the space that was put in beside it. */
export function removeFromPage(value: string, find: string): string | null {
  if (!find) return null;
  const page = pageChars(value);
  const at = page.text.indexOf(find);
  if (at < 0) return null;
  let start = at;
  let end = at + find.length;
  const before = page.text[start - 1];
  const after = page.text[end];
  if (before === " " && (after === undefined || /[\s.,;:!?)]/.test(after))) start -= 1;
  else if (after === " " && (before === undefined || before === "\n" || before === " ")) end += 1;
  // A paragraph the addition was given to itself goes with it.
  return splice(value, page, start, end, "").replace(/<p><\/p>$/, "");
}

/** One part of a page that a suggestion can be put into. */
interface Target {
  read: (project: Project) => string;
  write: (project: Project, value: string) => Project;
  /** Whether an addition with no place can go at the end of it. */
  append: boolean;
}

/** The parts of the project that make up the page the tutor was asked about. */
function targets(project: Project, step: StepKey, sectionId: string): Target[] {
  if (step === "brainstorm") {
    return [{ read: (item) => item.brainstormDoc, write: (item, value) => ({ ...item, brainstormDoc: value }), append: true }];
  }
  if (step === "research") {
    return [{ read: (item) => item.researchNotes, write: (item, value) => ({ ...item, researchNotes: value }), append: true }];
  }
  if (step === "outline") {
    return [
      { read: (item) => item.claim, write: (item, value) => ({ ...item, claim: value }), append: false },
      ...project.sections.map((section) => ({
        read: (item: Project) => item.sections.find((other) => other.id === section.id)?.title ?? "",
        write: (item: Project, value: string) => ({
          ...item,
          sections: item.sections.map((other) => (other.id === section.id ? { ...other, title: value } : other)),
        }),
        append: false,
      })),
    ];
  }
  const open = project.sections.some((section) => section.id === sectionId) ? [sectionId] : project.sections.map((section) => section.id);
  return open.map((id) => ({
    read: (item: Project) => item.drafts[id] ?? "",
    write: (item: Project, value: string) => ({ ...item, drafts: { ...item.drafts, [id]: value } }),
    append: open.length === 1,
  }));
}

/** The page with a suggestion's words put in, or null when its place is no longer there. */
function putIn(value: string, point: TutorPoint) {
  if (!point.suggestion) return null;
  if (point.kind === "add") return point.phrase ? insertInPage(value, point.phrase, point.suggestion) : null;
  return replaceInPage(value, point.phrase, point.suggestion);
}

/** The page with a suggestion's words taken back out, or null when they are no longer there as put in. */
function takeOut(value: string, point: TutorPoint) {
  if (!point.suggestion) return null;
  if (point.kind === "add") return removeFromPage(value, point.suggestion);
  return replaceInPage(value, point.suggestion, point.phrase);
}

function change(project: Project, step: StepKey, sectionId: string, point: TutorPoint, edit: (value: string, point: TutorPoint) => string | null) {
  for (const target of targets(project, step, sectionId)) {
    const next = edit(target.read(project), point);
    if (next !== null) return target.write(project, next);
  }
  return null;
}

/** Puts a suggestion's words into the page it was made for. Null when there is nowhere to put them. */
export function applySuggestion(project: Project, step: StepKey, sectionId: string, point: TutorPoint): Project | null {
  const placed = change(project, step, sectionId, point, putIn);
  if (placed || point.kind !== "add" || point.phrase || !point.suggestion) return placed;
  // An addition with no place goes at the end, when one part of the project is open.
  const open = targets(project, step, sectionId);
  if (open.length !== 1 || !open[0].append) return null;
  return open[0].write(project, appendParagraph(open[0].read(project), point.suggestion));
}

/** Takes a suggestion's words back out of the page. Null when the page no longer has them as they were put in. */
export function revertSuggestion(project: Project, step: StepKey, sectionId: string, point: TutorPoint): Project | null {
  return change(project, step, sectionId, point, takeOut);
}

export type SuggestionOutcome =
  /** The decision was recorded and the page was not touched. */
  | "recorded"
  /** The suggested words were put into the page. */
  | "applied"
  /** The suggested words were taken back out. */
  | "reverted"
  /** Use was chosen, but the place is no longer in the page, so nothing was put in. */
  | "missing"
  /** The words were put in earlier and have changed since, so they were left as they are. */
  | "kept";

/**
 * Records the writer's choice for one suggestion of a tutor reply. Choosing the same thing again
 * clears it.
 *
 * Use puts the suggested words into the page, after keeping the draft as it was in the edit
 * history. Don't use, or clearing Use, takes them back out when they are still there as put in.
 * Adapt leaves the page alone, so the writer can change what was put in.
 */
export function chooseSuggestion(
  project: Project,
  entryId: string,
  index: number,
  disposition: Disposition,
  context: { draft: string; now: string; versionId: string },
): { project: Project; outcome: SuggestionOutcome } {
  const entry = project.log.find((item) => item.id === entryId);
  const point = entry?.points?.[index];
  if (!entry || !point) return { project, outcome: "recorded" };
  const next = point.disposition === disposition ? undefined : disposition;
  let base = project;
  let applied = point.applied === true;
  let after = context.draft;
  let outcome: SuggestionOutcome = "recorded";

  if (next === "used" && point.suggestion && !applied) {
    // The draft as it was is kept first, so the edit history can undo what the tutor's words changed.
    const kept = entry.step === "draft" || entry.step === "revise" || entry.step === "format" ? saveVersion(project, "auto", context.now, context.versionId) : project;
    const changed = applySuggestion(kept, entry.step, entry.sectionId, point);
    if (changed) {
      base = changed;
      applied = true;
      outcome = "applied";
      after = (point.phrase ? putIn(context.draft, point) : null) ?? `${context.draft}${context.draft ? "\n\n" : ""}${point.suggestion}`;
    } else {
      outcome = "missing";
    }
  } else if (applied && next !== "used" && next !== "adapted") {
    const changed = revertSuggestion(project, entry.step, entry.sectionId, point);
    if (changed) {
      base = changed;
      outcome = "reverted";
      after = takeOut(context.draft, point) ?? context.draft;
    } else {
      outcome = "kept";
    }
    applied = false;
  }

  const decided: LogEntry = {
    ...entry,
    afterText: after,
    points: (entry.points ?? []).map((item, at) => {
      if (at !== index) return item;
      const changed: TutorPoint = { ...item };
      if (next) changed.disposition = next;
      else delete changed.disposition;
      if (applied) changed.applied = true;
      else delete changed.applied;
      return changed;
    }),
  };
  return { project: { ...base, log: base.log.map((item) => (item.id === entryId ? decided : item)) }, outcome };
}
