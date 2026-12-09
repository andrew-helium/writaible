import { normalizeRevisions } from "@/lib/revisions";
import type {
  ArchivedDraft,
  CitationLink,
  LogEntry,
  MindLink,
  MindNode,
  OutlineSection,
  Project,
  SourceRecord,
  WorkflowCard,
  WorkflowRepeat,
} from "@/lib/types";
import { DEFAULT_TUTOR_ALLOWANCE, STEPS, TUTOR_FUNCTIONS, TUTOR_POINT_LIMIT, type TutorAllowance, type TutorFunctionId } from "@/lib/types";
import { MIND_LINK_LIMIT, cleanLinks } from "@/lib/mind-map";
import { plainText } from "@/lib/rich-text";
import { SECTION_NOTE_LIMIT, WORKFLOW_LIMIT, WORKFLOW_NOTE_LIMIT, cleanRepeats, isStepToken, workflowCards } from "@/lib/workflow";

const SOURCE_ORIGINS = new Set(["manual", "pdf", "zotero"]);
const SOURCE_KINDS = new Set(["journal", "book", "chapter", "webpage", "report", "other"]);
const STYLES = new Set(["MLA", "APA", "Chicago"]);
const DISPOSITIONS = new Set(["used", "adapted", "unused"]);

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function tutorAllowance(value: unknown): TutorAllowance {
  const raw = value && typeof value === "object" ? (value as Partial<TutorAllowance>) : {};
  return {
    surface: raw.surface !== false,
    structural: raw.structural === true,
    idea: raw.idea === true,
    reasoning: raw.reasoning === true,
  };
}

function workflowList(value: unknown): WorkflowCard[] | null {
  if (!Array.isArray(value)) return null;
  const cards: WorkflowCard[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<WorkflowCard>;
    const id = asString(raw.id);
    if (!id || seen.has(id) || !isStepToken(asString(raw.step))) continue;
    seen.add(id);
    cards.push({ id, step: raw.step as WorkflowCard["step"], note: asString(raw.note).slice(0, WORKFLOW_NOTE_LIMIT) });
    if (cards.length === WORKFLOW_LIMIT) break;
  }
  return cards.length ? cards : null;
}

function workflowRepeats(raw: Record<string, unknown>, cards: WorkflowCard[] | null): WorkflowRepeat[] {
  // Projects saved before repeats could be more than one kept a single loop.
  const saved: unknown[] = Array.isArray(raw.workflowRepeats)
    ? raw.workflowRepeats
    : raw.workflowLoop && typeof raw.workflowLoop === "object"
      ? [{ ...raw.workflowLoop, id: "repeat_1", pass: raw.loopPass, open: raw.loopOpen }]
      : [];
  const repeats: WorkflowRepeat[] = [];
  for (const item of saved.slice(0, WORKFLOW_LIMIT)) {
    if (!item || typeof item !== "object") continue;
    const value = item as Partial<WorkflowRepeat>;
    const times = typeof value.times === "number" && Number.isInteger(value.times) && value.times >= 1 ? value.times : null;
    repeats.push({
      id: asString(value.id),
      startId: asString(value.startId),
      endId: asString(value.endId),
      times,
      pass: typeof value.pass === "number" && value.pass >= 0 ? value.pass : 0,
      open: value.open !== false,
    });
  }
  return cleanRepeats(workflowCards(cards), repeats);
}

function tutorBypass(value: unknown): TutorFunctionId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TutorFunctionId => TUTOR_FUNCTIONS.some((fn) => fn.id === item));
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const drafts: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") drafts[key] = entry;
  }
  return drafts;
}

export function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyProject(): Project {
  return {
    version: 1,
    id: createId("project"),
    title: "",
    writingFor: "",
    helpOn: "",
    tutorAllowance: { ...DEFAULT_TUTOR_ALLOWANCE },
    tutorBypass: [],
    assignmentPrompt: "",
    researchQuestion: "",
    style: "MLA",
    wordGoal: 500,
    customOrder: null,
    workflow: null,
    workflowRepeats: [],
    brainstormDoc: "",
    mindNodes: [],
    mindLinks: [],
    researchNotes: "",
    sources: [],
    claim: "",
    sections: [],
    drafts: {},
    revisionPriority: "",
    snapshots: {},
    revisions: [],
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
  return { id, title: asString(raw.title, "Untitled section"), note: asString(raw.note).slice(0, SECTION_NOTE_LIMIT) };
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

function mindLinks(value: unknown, nodes: MindNode[]): MindLink[] {
  if (!Array.isArray(value)) return [];
  const links: MindLink[] = [];
  for (const item of value.slice(0, MIND_LINK_LIMIT)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<MindLink>;
    links.push({ id: asString(raw.id), from: asString(raw.from), to: asString(raw.to) });
  }
  return cleanLinks(nodes, links);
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
    points: (Array.isArray(raw.points) ? raw.points : [])
      .filter(
        (item): item is { phrase: string; reason: string } =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as { phrase?: unknown }).phrase === "string" &&
          typeof (item as { reason?: unknown }).reason === "string",
      )
      .slice(0, TUTOR_POINT_LIMIT)
      .map((item) => ({ phrase: item.phrase.slice(0, 320), reason: item.reason.slice(0, 500) })),
    response: asString(raw.response),
    why: asString(raw.why),
    nextAction: asString(raw.nextAction),
    label: asString(raw.label),
    ruling: asString(raw.ruling),
    rulingAccepted: raw.rulingAccepted === true,
    rulingFunction: TUTOR_FUNCTIONS.some((item) => item.id === raw.rulingFunction)
      ? (raw.rulingFunction as TutorFunctionId)
      : "",
    rulingVerdict: raw.rulingVerdict === "true" || raw.rulingVerdict === "false" ? raw.rulingVerdict : null,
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
  const mindNodes = Array.isArray(raw.mindNodes)
    ? raw.mindNodes.map(node).filter((item): item is MindNode => item !== null)
    : [];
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
    id: asString(raw.id) || base.id,
    title: asString(raw.title),
    writingFor: asString(raw.writingFor).slice(0, 280),
    helpOn: asString(raw.helpOn).slice(0, 280),
    tutorAllowance: tutorAllowance(raw.tutorAllowance),
    tutorBypass: tutorBypass(raw.tutorBypass),
    assignmentPrompt: asString(raw.assignmentPrompt),
    researchQuestion: asString(raw.researchQuestion),
    style: STYLES.has(asString(raw.style)) ? (raw.style as Project["style"]) : "MLA",
    wordGoal: goal,
    customOrder: Array.isArray(raw.customOrder)
      ? raw.customOrder.filter((token): token is string => typeof token === "string")
      : null,
    workflow: workflowList(raw.workflow),
    workflowRepeats: workflowRepeats(raw as Record<string, unknown>, workflowList(raw.workflow)),
    brainstormDoc: asString(raw.brainstormDoc),
    mindNodes,
    mindLinks: mindLinks(raw.mindLinks, mindNodes),
    researchNotes: asString(raw.researchNotes),
    sources: Array.isArray(raw.sources)
      ? raw.sources.map(source).filter((item): item is SourceRecord => item !== null)
      : [],
    claim: asString(raw.claim),
    sections,
    drafts,
    revisionPriority: asString(raw.revisionPriority),
    snapshots,
    revisions: normalizeRevisions(raw.revisions),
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

export function projectLabel(project: Project) {
  const source = project.title.trim() || project.writingFor.trim();
  if (!source) return "Untitled project";
  const sentence = source.split(/(?<=[.?!])\s/)[0] ?? source;
  return sentence.length > 80 ? `${sentence.slice(0, 80).trimEnd()}…` : sentence;
}

export function projectWordCount(project: Project) {
  const chunks = [
    plainText(project.brainstormDoc),
    plainText(project.researchNotes),
    project.claim,
    ...Object.values(project.drafts).map((text) => plainText(text)),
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
      const body = plainText(project.drafts[section.id] ?? "");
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
    id: "project_sample",
    title: "Beyond the Printing Press",
    writingFor: "A seminar essay of 1,200–1,500 words responding to Elizabeth Eisenstein’s claim about print.",
    helpOn: "Hearing my own argument instead of only summarizing the historians.",
    tutorAllowance: { ...DEFAULT_TUTOR_ALLOWANCE },
    tutorBypass: [],
    assignmentPrompt:
      "In 1,200–1,500 words, respond to Elizabeth Eisenstein’s claim that print standardized knowledge and spread ideas. Use at least one source that complicates her account. Your reader should be able to tell when you are summarizing a historian and when you are making your own claim.",
    researchQuestion:
      "Did print replace manuscript culture quickly, or did local habits keep shaping how books moved?",
    style: "MLA",
    wordGoal: 1400,
    customOrder: null,
    workflow: null,
    workflowRepeats: [],
    brainstormDoc:
      "I keep coming back to two things: Eisenstein’s story of rapid, standardizing change, and Johns’s insistence that local printers and readers resisted that story. I am also curious about oral news that kept circulating after print arrived. The outcome I care about is not how many books existed, but whether people in one city actually started trusting the same text.",
    mindNodes: [
      { id: "node_center", text: "What changed after print?", x: 280, y: 180, parentId: null },
      { id: "node_rapid", text: "Rapid standardization", x: 80, y: 70, parentId: "node_center" },
      { id: "node_local", text: "Local resistance", x: 500, y: 80, parentId: "node_center" },
      { id: "node_oral", text: "Oral news kept moving", x: 300, y: 340, parentId: "node_center" },
    ],
    mindLinks: [{ id: "link_news", from: "node_local", to: "node_oral" }],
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
      { id: "sec_intro", title: "Introduction", note: "Set up Eisenstein’s claim and say where I part from it." },
      { id: "sec_eisenstein", title: "Eisenstein’s claim", note: "" },
      { id: "sec_local", title: "Local resistance", note: "" },
      { id: "sec_synthesis", title: "What the contrast means", note: "" },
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
    revisionPriority: "Move from describing each historian to saying what the contrast means.",
    snapshots: {},
    revisions: [],
    citationLinks: [],
    archivedDrafts: [],
    log: [],
    updatedAt: now,
  };
}
