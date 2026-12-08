import type {
  ArchivedDraft,
  CitationLink,
  LogEntry,
  MindNode,
  OutlineSection,
  Project,
  SourceRecord,
} from "@/lib/types";
import { STEPS } from "@/lib/types";

const SOURCE_ORIGINS = new Set(["manual", "pdf", "zotero"]);
const SOURCE_KINDS = new Set(["journal", "book", "chapter", "webpage", "report", "other"]);
const STYLES = new Set(["MLA", "APA", "Chicago"]);
const DISPOSITIONS = new Set(["used", "adapted", "unused"]);

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const drafts: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") drafts[key] = entry;
  }
  return drafts;
}

export function emptyProject(): Project {
  return {
    version: 1,
    title: "",
    assignmentPrompt: "",
    researchQuestion: "",
    style: "MLA",
    wordGoal: 500,
    customOrder: null,
    brainstormDoc: "",
    mindNodes: [],
    researchNotes: "",
    sources: [],
    claim: "",
    sections: [],
    drafts: {},
    instructorFeedback: "",
    revisionPriority: "",
    revisionPass: "argument",
    snapshots: {},
    citationLinks: [],
    archivedDrafts: [],
    log: [],
    updatedAt: new Date(0).toISOString(),
  };
}

function source(value: unknown): SourceRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<SourceRecord>;
  const id = asString(raw.id);
  if (!id) return null;
  return {
    id,
    origin: SOURCE_ORIGINS.has(asString(raw.origin))
      ? (raw.origin as SourceRecord["origin"])
      : "manual",
    kind: SOURCE_KINDS.has(asString(raw.kind)) ? (raw.kind as SourceRecord["kind"]) : "other",
    title: asString(raw.title),
    authors: asString(raw.authors),
    year: asString(raw.year),
    container: asString(raw.container),
    volume: asString(raw.volume),
    issue: asString(raw.issue),
    pages: asString(raw.pages),
    publisher: asString(raw.publisher),
    doi: asString(raw.doi),
    url: asString(raw.url),
    accessed: asString(raw.accessed),
    abstract: asString(raw.abstract),
    notes: asString(raw.notes),
    fileName: asString(raw.fileName),
  };
}

function section(value: unknown): OutlineSection | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<OutlineSection>;
  const id = asString(raw.id);
  if (!id) return null;
  return { id, title: asString(raw.title, "Untitled section") };
}

function node(value: unknown): MindNode | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<MindNode>;
  const id = asString(raw.id);
  if (!id) return null;
  return {
    id,
    text: asString(raw.text),
    x: typeof raw.x === "number" ? raw.x : 40,
    y: typeof raw.y === "number" ? raw.y : 40,
    parentId: typeof raw.parentId === "string" ? raw.parentId : null,
  };
}

function logEntry(value: unknown): LogEntry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<LogEntry>;
  const id = asString(raw.id);
  if (!id) return null;
  const step = STEPS.includes(raw.step as (typeof STEPS)[number])
    ? (raw.step as LogEntry["step"])
    : "brainstorm";
  const sourceKind =
    raw.source === "gemini" || raw.source === "lovable" || raw.source === "offline" || raw.source === "self"
      ? raw.source
      : "offline";
  return {
    id,
    createdAt: asString(raw.createdAt, new Date(0).toISOString()),
    step,
    sectionId: asString(raw.sectionId),
    sectionTitle: asString(raw.sectionTitle),
    source: sourceKind,
    tool: asString(raw.tool),
    purpose: asString(raw.purpose),
    studentRequest: asString(raw.studentRequest),
    draftExcerpt: asString(raw.draftExcerpt),
    quotedPhrase: asString(raw.quotedPhrase),
    response: asString(raw.response),
    why: asString(raw.why),
    nextAction: asString(raw.nextAction),
    label: asString(raw.label),
    disposition: DISPOSITIONS.has(asString(raw.disposition))
      ? (raw.disposition as LogEntry["disposition"])
      : null,
    changeNote: asString(raw.changeNote),
    beforeText: asString(raw.beforeText),
    afterText: asString(raw.afterText),
    included: raw.included !== false,
    includeExcerpt: raw.includeExcerpt !== false,
    includeResponse: raw.includeResponse !== false,
    includeNote: raw.includeNote !== false,
    includeRevision: raw.includeRevision !== false,
  };
}

export function normalizeProject(input: unknown): Project {
  const base = emptyProject();
  if (!input || typeof input !== "object") return base;
  const raw = input as Partial<Project>;
  const sections = Array.isArray(raw.sections)
    ? raw.sections.map(section).filter((item): item is OutlineSection => item !== null)
    : [];
  const drafts = asRecord(raw.drafts);
  for (const item of sections) {
    if (typeof drafts[item.id] !== "string") drafts[item.id] = "";
  }
  const snapshots: Project["snapshots"] = {};
  if (raw.snapshots && typeof raw.snapshots === "object") {
    for (const [key, value] of Object.entries(raw.snapshots)) {
      if (value && typeof value === "object" && typeof (value as { before?: unknown }).before === "string") {
        snapshots[key] = {
          before: (value as { before: string }).before,
          capturedAt: asString((value as { capturedAt?: unknown }).capturedAt, base.updatedAt),
        };
      }
    }
  }
  const goal = typeof raw.wordGoal === "number" && raw.wordGoal > 0 ? Math.min(raw.wordGoal, 20000) : 500;
  return {
    ...base,
    title: asString(raw.title),
    assignmentPrompt: asString(raw.assignmentPrompt),
    researchQuestion: asString(raw.researchQuestion),
    style: STYLES.has(asString(raw.style)) ? (raw.style as Project["style"]) : "MLA",
    wordGoal: goal,
    customOrder: Array.isArray(raw.customOrder)
      ? raw.customOrder.filter((token): token is string => typeof token === "string")
      : null,
    brainstormDoc: asString(raw.brainstormDoc),
    mindNodes: Array.isArray(raw.mindNodes)
      ? raw.mindNodes.map(node).filter((item): item is MindNode => item !== null)
      : [],
    researchNotes: asString(raw.researchNotes),
    sources: Array.isArray(raw.sources)
      ? raw.sources.map(source).filter((item): item is SourceRecord => item !== null)
      : [],
    claim: asString(raw.claim),
    sections,
    drafts,
    instructorFeedback: asString(raw.instructorFeedback),
    revisionPriority: asString(raw.revisionPriority),
    revisionPass: raw.revisionPass === "sentences" ? "sentences" : "argument",
    snapshots,
    citationLinks: Array.isArray(raw.citationLinks)
      ? raw.citationLinks.filter(
          (link): link is CitationLink =>
            Boolean(link) &&
            typeof link === "object" &&
            typeof (link as CitationLink).citation === "string" &&
            typeof (link as CitationLink).sourceId === "string",
        )
      : [],
    archivedDrafts: Array.isArray(raw.archivedDrafts)
      ? raw.archivedDrafts.filter(
          (item): item is ArchivedDraft =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as ArchivedDraft).id === "string" &&
            typeof (item as ArchivedDraft).text === "string",
        )
      : [],
    log: Array.isArray(raw.log)
      ? raw.log.map(logEntry).filter((item): item is LogEntry => item !== null)
      : [],
    updatedAt: asString(raw.updatedAt, base.updatedAt),
  };
}

export function projectWordCount(project: Project) {
  const chunks = [
    project.brainstormDoc,
    project.researchNotes,
    project.claim,
    ...Object.values(project.drafts),
  ];
  return chunks.reduce((total, text) => {
    const trimmed = text.trim();
    if (!trimmed) return total;
    return total + trimmed.split(/\s+/).length;
  }, 0);
}

export function joinedDraft(project: Project) {
  return project.sections
    .map((section) => {
      const body = project.drafts[section.id] ?? "";
      if (!section.title.trim() && !body.trim()) return "";
      return `${section.title}\n\n${body}`.trim();
    })
    .filter(Boolean)
    .join("\n\n");
}

export function sampleProject(): Project {
  const now = "2026-03-02T15:00:00.000Z";
  return {
    version: 1,
    title: "Beyond the Printing Press",
    assignmentPrompt:
      "In 1,200–1,500 words, respond to Elizabeth Eisenstein’s claim that print standardized knowledge and spread ideas. Use at least one source that complicates her account. Your reader should be able to tell when you are summarizing a historian and when you are making your own claim.",
    researchQuestion:
      "Did print replace manuscript culture quickly, or did local habits keep shaping how books moved?",
    style: "MLA",
    wordGoal: 1400,
    customOrder: null,
    brainstormDoc:
      "I keep coming back to two things: Eisenstein’s story of rapid, standardizing change, and Johns’s insistence that local printers and readers resisted that story. I am also curious about oral news that kept circulating after print arrived. The outcome I care about is not how many books existed, but whether people in one city actually started trusting the same text.",
    mindNodes: [
      { id: "node_center", text: "What changed after print?", x: 280, y: 180, parentId: null },
      { id: "node_rapid", text: "Rapid standardization", x: 80, y: 70, parentId: "node_center" },
      { id: "node_local", text: "Local resistance", x: 500, y: 80, parentId: "node_center" },
      { id: "node_oral", text: "Oral news kept moving", x: 300, y: 340, parentId: "node_center" },
    ],
    researchNotes:
      "Eisenstein argues that print made texts more fixed and let ideas travel farther. Johns argues that printers, correctors, and readers in particular places decided what counted as reliable. Grafton’s notes, from the PDF I saved, talk about scholars still comparing handwritten copies. None of these notes show a study that measures whether a city’s official record became more uniform.",
    sources: [
      {
        id: "src_eisenstein",
        origin: "zotero",
        kind: "book",
        title: "The Printing Press as an Agent of Change",
        authors: "Eisenstein, Elizabeth",
        year: "1979",
        container: "",
        volume: "",
        issue: "",
        pages: "",
        publisher: "Cambridge University Press",
        doi: "",
        url: "",
        accessed: "",
        abstract:
          "Argues that printing standardized texts and accelerated the spread of knowledge across early modern Europe.",
        notes: "Use her claim about fixity. I only have the book, not a chapter photocopy.",
        fileName: "",
      },
      {
        id: "src_johns",
        origin: "zotero",
        kind: "book",
        title: "The Nature of the Book",
        authors: "Johns, Adrian",
        year: "1998",
        container: "",
        volume: "",
        issue: "",
        pages: "",
        publisher: "University of Chicago Press",
        doi: "",
        url: "",
        accessed: "",
        abstract:
          "Argues that the reliability of print was made locally, through credit, piracy, and the habits of particular workshops.",
        notes: "This is the complication. He pushes against a single print revolution.",
        fileName: "",
      },
      {
        id: "src_grafton",
        origin: "pdf",
        kind: "journal",
        title: "The Importance of Being Printed",
        authors: "Grafton, Anthony",
        year: "",
        container: "Journal of Interdisciplinary History",
        volume: "11",
        issue: "",
        pages: "",
        publisher: "",
        doi: "",
        url: "",
        accessed: "",
        abstract: "",
        notes: "PDF on my desk. Scholars still collated manuscripts. I need the year and pages before I cite it.",
        fileName: "grafton-notes.pdf",
      },
    ],
    claim:
      "Print did not simply replace manuscript culture. The interesting change is the tension between a promise of standard texts and the local habits that decided which texts counted.",
    sections: [
      { id: "sec_intro", title: "Introduction" },
      { id: "sec_eisenstein", title: "Eisenstein’s claim" },
      { id: "sec_local", title: "Local resistance" },
      { id: "sec_synthesis", title: "What the contrast means" },
    ],
    drafts: {
      sec_intro:
        "While Elizabeth Eisenstein argues that print standardized knowledge and sparked the democratization of ideas, many historians suggest that the transition was far more uneven. In early modern Europe, manuscript culture and oral traditions continued to shape how information circulated.",
      sec_eisenstein:
        "Eisenstein finds that printed copies of the same work could travel farther than a handwritten exemplar (Eisenstein 71). This sentence tells the reader what she concluded about reach. I have not yet said what that conclusion does for my own question about trust in one city.",
      sec_local:
        "Johns emphasizes the workshop. A text became credible when particular printers and readers stood behind it, not when a press existed in the abstract (Johns 19).",
      sec_synthesis:
        "A later study of parish attendance claims the opposite pattern (Rivera 42). I dropped that citation in while taking notes, and I am not sure which saved source it belongs to.",
    },
    instructorFeedback: "Too much summary. I can hear the historians, but I cannot yet hear your argument.",
    revisionPriority: "Move from describing each historian to saying what the contrast means.",
    revisionPass: "argument",
    snapshots: {},
    citationLinks: [],
    archivedDrafts: [],
    log: [],
    updatedAt: now,
  };
}
