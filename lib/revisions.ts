import { plainText } from "@/lib/rich-text";
import type { Project, RevisionSection, RevisionVersion } from "@/lib/types";

/** How many versions a project keeps. Past this, the oldest automatic ones go first. */
export const REVISION_LIMIT = 40;
/** The most text, in characters, all the versions may hold together, so the history cannot fill the browser's storage. */
export const REVISION_BUDGET = 1_500_000;
/** While the writer revises, a version is kept automatically at most this often. */
export const AUTO_GAP_MS = 10 * 60 * 1000;
/** Above this many word-pair comparisons, two texts are compared paragraph by paragraph instead. */
const WORD_DIFF_BUDGET = 9_000_000;

const KINDS = new Set<RevisionVersion["kind"]>(["saved", "auto", "restore"]);

/** The draft as it stands: every section on the outline, in order, with its formatted text. */
export function draftSections(project: Project): RevisionSection[] {
  return project.sections.map((section) => ({ id: section.id, title: section.title, text: project.drafts[section.id] ?? "" }));
}

export function sameSections(a: RevisionSection[], b: RevisionSection[]) {
  return a.length === b.length && a.every((section, index) => section.id === b[index].id && section.title === b[index].title && section.text === b[index].text);
}

/** Whether the draft differs from the newest version, or there is no version yet. */
export function hasUnsavedChanges(project: Project) {
  const latest = project.revisions[0];
  return !latest || !sameSections(latest.sections, draftSections(project));
}

const versionSize = (version: RevisionVersion) => version.sections.reduce((sum, section) => sum + section.text.length, 0);

function prune(revisions: RevisionVersion[]) {
  const kept = [...revisions];
  let size = kept.reduce((sum, version) => sum + versionSize(version), 0);
  while (kept.length > 1 && (kept.length > REVISION_LIMIT || size > REVISION_BUDGET)) {
    // The newest version is never the one dropped.
    let drop = -1;
    for (let index = kept.length - 1; index > 0; index -= 1) {
      if (kept[index].kind === "auto") {
        drop = index;
        break;
      }
    }
    const at = drop > 0 ? drop : kept.length - 1;
    size -= versionSize(kept[at]);
    kept.splice(at, 1);
  }
  return kept;
}

/**
 * Keeps the draft as a new version, newest first. A version the writer saves takes the revision
 * priority as its note. Returns the same project when the draft matches the newest version.
 */
export function saveVersion(project: Project, kind: RevisionVersion["kind"], now: string, id: string): Project {
  if (!hasUnsavedChanges(project)) return project;
  const version: RevisionVersion = {
    id,
    savedAt: now,
    kind,
    note: kind === "saved" ? project.revisionPriority.trim() : "",
    sections: draftSections(project),
  };
  return { ...project, revisions: prune([version, ...project.revisions]) };
}

/**
 * Called just before an edit in Revise and edit. Keeps the draft as it was before that edit when
 * there is no version yet, or when the newest one is older than the gap, so the history has a
 * starting point and then a version every so often without the writer asking.
 */
export function autoVersion(project: Project, now: string, id: string): Project {
  if (!project.sections.some((section) => plainText(project.drafts[section.id] ?? "").trim())) return project;
  const latest = project.revisions[0];
  if (latest) {
    const age = new Date(now).getTime() - new Date(latest.savedAt).getTime();
    if (Number.isFinite(age) && age >= 0 && age < AUTO_GAP_MS) return project;
  }
  return saveVersion(project, "auto", now, id);
}

/** Which sections of a version can be put back, and which are no longer on the outline. */
export function restorePlan(project: Project, version: RevisionVersion) {
  const onOutline = new Set(project.sections.map((section) => section.id));
  return {
    restored: version.sections.filter((section) => onOutline.has(section.id)).length,
    missing: version.sections.filter((section) => !onOutline.has(section.id)).map((section) => section.title || "Untitled section"),
  };
}

/**
 * Puts a version's text back into the draft. The draft as it was is kept as a version first, so a
 * restore can itself be undone. Sections added to the outline since that version keep their text,
 * and sections removed from the outline since are left out.
 */
export function restoreVersion(project: Project, versionId: string, now: string, id: string): Project {
  const version = project.revisions.find((item) => item.id === versionId);
  if (!version) return project;
  const kept = saveVersion(project, "restore", now, id);
  const onOutline = new Set(kept.sections.map((section) => section.id));
  const drafts = { ...kept.drafts };
  for (const section of version.sections) if (onOutline.has(section.id)) drafts[section.id] = section.text;
  return { ...kept, drafts };
}

export function setVersionNote(project: Project, versionId: string, note: string): Project {
  return { ...project, revisions: project.revisions.map((item) => (item.id === versionId ? { ...item, note } : item)) };
}

/** Takes one version out of the history. The draft itself is not touched. */
export function removeVersion(project: Project, versionId: string): Project {
  if (!project.revisions.some((item) => item.id === versionId)) return project;
  return { ...project, revisions: project.revisions.filter((item) => item.id !== versionId) };
}

/** Reads saved versions back, dropping anything malformed. */
export function normalizeRevisions(raw: unknown): RevisionVersion[] {
  if (!Array.isArray(raw)) return [];
  const versions: RevisionVersion[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const data = item as { id?: unknown; savedAt?: unknown; kind?: unknown; note?: unknown; sections?: unknown };
    if (typeof data.id !== "string" || !data.id || ids.has(data.id) || typeof data.savedAt !== "string" || !Array.isArray(data.sections)) continue;
    if (Number.isNaN(new Date(data.savedAt).getTime())) continue;
    const sections: RevisionSection[] = [];
    for (const part of data.sections) {
      if (!part || typeof part !== "object") continue;
      const section = part as { id?: unknown; title?: unknown; text?: unknown };
      if (typeof section.id !== "string" || !section.id || typeof section.text !== "string") continue;
      sections.push({ id: section.id, title: typeof section.title === "string" ? section.title : "", text: section.text });
    }
    ids.add(data.id);
    versions.push({
      id: data.id,
      savedAt: data.savedAt,
      kind: KINDS.has(data.kind as RevisionVersion["kind"]) ? (data.kind as RevisionVersion["kind"]) : "saved",
      note: typeof data.note === "string" ? data.note.slice(0, 2000) : "",
      sections,
    });
  }
  versions.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
  return prune(versions);
}

export interface DiffPart {
  kind: "same" | "added" | "removed";
  text: string;
}

function push(parts: DiffPart[], kind: DiffPart["kind"], text: string) {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.kind === kind) last.text += text;
  else parts.push({ kind, text });
}

/** The longest run of tokens two lists share, as a list of steps from the first to the second. */
function diffTokens(before: string[], after: string[], parts: DiffPart[]) {
  const rows = before.length;
  const cols = after.length;
  const width = cols + 1;
  const table = new Uint32Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        before[i] === after[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  // Within one stretch of change, what was removed is listed before what replaced it.
  let removed = "";
  let added = "";
  const flush = () => {
    push(parts, "removed", removed);
    push(parts, "added", added);
    removed = "";
    added = "";
  };
  while (i < rows && j < cols) {
    if (before[i] === after[j]) {
      flush();
      push(parts, "same", before[i]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      removed += before[i];
      i += 1;
    } else {
      added += after[j];
      j += 1;
    }
  }
  while (i < rows) removed += before[i++];
  while (j < cols) added += after[j++];
  flush();
}

/** Words, runs of white space, and single punctuation marks, so a changed word does not take its comma or period with it. */
const words = (text: string): string[] => text.match(/\s+|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu) ?? [];
const paragraphs = (text: string): string[] => text.match(/[^\n]*\n+|[^\n]+$/g) ?? [];

const isSmall = (text: string) => !/[\p{L}\p{N}\n]/u.test(text);

/**
 * Joins changes that only a space or a punctuation mark keeps apart, so a reworded phrase reads as
 * one removal and one addition rather than a string of single words.
 */
function joinChanges(parts: DiffPart[]) {
  const joined: DiffPart[] = [];
  let index = 0;
  while (index < parts.length) {
    if (parts[index].kind === "same") {
      push(joined, "same", parts[index].text);
      index += 1;
      continue;
    }
    let end = index;
    while (end + 1 < parts.length) {
      const next = parts[end + 1];
      if (next.kind !== "same") end += 1;
      else if (isSmall(next.text) && end + 2 < parts.length && parts[end + 2].kind !== "same") end += 2;
      else break;
    }
    const run = parts.slice(index, end + 1);
    if (run.some((part) => part.kind === "removed") && run.some((part) => part.kind === "added")) {
      push(joined, "removed", run.filter((part) => part.kind !== "added").map((part) => part.text).join(""));
      push(joined, "added", run.filter((part) => part.kind !== "removed").map((part) => part.text).join(""));
    } else {
      for (const part of run) push(joined, part.kind, part.text);
    }
    index = end + 1;
  }
  return joined;
}

/**
 * What changed between two texts, word by word: what stayed, what was removed, and what was added,
 * in reading order. Very long texts are compared paragraph by paragraph.
 */
export function diffWords(before: string, after: string): DiffPart[] {
  if (before === after) return before ? [{ kind: "same", text: before }] : [];
  let a = words(before);
  let b = words(after);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const parts: DiffPart[] = [];
  push(parts, "same", a.slice(0, head).join(""));
  const end = a.slice(a.length - tail).join("");
  a = a.slice(head, a.length - tail);
  b = b.slice(head, b.length - tail);
  if (a.length * b.length <= WORD_DIFF_BUDGET) {
    diffTokens(a, b, parts);
  } else {
    const pa = paragraphs(a.join(""));
    const pb = paragraphs(b.join(""));
    if (pa.length * pb.length <= WORD_DIFF_BUDGET) diffTokens(pa, pb, parts);
    else {
      push(parts, "removed", a.join(""));
      push(parts, "added", b.join(""));
    }
  }
  push(parts, "same", end);
  return joinChanges(parts);
}

const countWords = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;

export interface SectionChange {
  id: string;
  title: string;
  /**
   * `first`: there is no earlier version to compare with. `new`: the section was not in the earlier
   * version. `gone`: it was in the earlier version and is not in this one.
   */
  status: "same" | "changed" | "new" | "gone" | "first";
  parts: DiffPart[];
  /** Words added and removed since the earlier version. */
  added: number;
  removed: number;
}

/** Section by section, what a version changed compared with the one before it. Pass null when there is none before. */
export function versionChanges(older: RevisionSection[] | null, newer: RevisionSection[]): SectionChange[] {
  const changes: SectionChange[] = newer.map((section) => {
    const text = plainText(section.text).trim();
    const title = section.title || "Untitled section";
    if (older === null) return { id: section.id, title, status: "first", parts: text ? [{ kind: "same", text }] : [], added: 0, removed: 0 };
    const before = older.find((item) => item.id === section.id);
    if (!before) return { id: section.id, title, status: "new", parts: text ? [{ kind: "added", text }] : [], added: countWords(text), removed: 0 };
    const parts = diffWords(plainText(before.text).trim(), text);
    const added = parts.reduce((sum, part) => sum + (part.kind === "added" ? countWords(part.text) : 0), 0);
    const removed = parts.reduce((sum, part) => sum + (part.kind === "removed" ? countWords(part.text) : 0), 0);
    return { id: section.id, title, status: parts.some((part) => part.kind !== "same") ? "changed" : "same", parts, added, removed };
  });
  for (const section of older ?? []) {
    if (newer.some((item) => item.id === section.id)) continue;
    const text = plainText(section.text).trim();
    changes.push({
      id: section.id,
      title: section.title || "Untitled section",
      status: "gone",
      parts: text ? [{ kind: "removed", text }] : [],
      added: 0,
      removed: countWords(text),
    });
  }
  return changes;
}

const changeCache = new WeakMap<RevisionSection[], { older: RevisionSection[] | null; changes: SectionChange[] }>();

/** `versionChanges`, remembered for a version's own list of sections, so a long history is compared once. */
export function cachedChanges(older: RevisionSection[] | null, newer: RevisionSection[]) {
  const hit = changeCache.get(newer);
  if (hit && hit.older === older) return hit.changes;
  const changes = versionChanges(older, newer);
  changeCache.set(newer, { older, changes });
  return changes;
}

export function changeTotals(changes: SectionChange[]) {
  return changes.reduce((sum, change) => ({ added: sum.added + change.added, removed: sum.removed + change.removed }), { added: 0, removed: 0 });
}

/** A short count of a version's changes, such as "12 words added, 3 removed". */
export function changeSummary(changes: SectionChange[]) {
  if (changes.some((change) => change.status === "first")) return "Earliest version kept";
  const { added, removed } = changeTotals(changes);
  if (added === 0 && removed === 0) return "No change in wording";
  const plural = (count: number) => (count === 1 ? "word" : "words");
  if (removed === 0) return `${added} ${plural(added)} added`;
  if (added === 0) return `${removed} ${plural(removed)} removed`;
  return `${added} ${plural(added)} added, ${removed} removed`;
}
