export const STEPS = [
  "brainstorm",
  "research",
  "outline",
  "draft",
  "revise",
  "format",
] as const;

export type StepKey = (typeof STEPS)[number];

export type CitationStyle = "MLA" | "APA" | "Chicago";

export type SourceOrigin = "manual" | "pdf" | "zotero";

export type SourceKind =
  | "journal"
  | "book"
  | "chapter"
  | "webpage"
  | "report"
  | "other";

export interface SourceRecord {
  id: string;
  origin: SourceOrigin;
  kind: SourceKind;
  title: string;
  authors: string;
  year: string;
  container: string;
  volume: string;
  issue: string;
  pages: string;
  publisher: string;
  doi: string;
  url: string;
  accessed: string;
  abstract: string;
  notes: string;
  fileName: string;
}

export interface OutlineSection {
  id: string;
  title: string;
}

export interface MindNode {
  id: string;
  text: string;
  x: number;
  y: number;
  parentId: string | null;
}

export type Disposition = "used" | "adapted" | "unused";

export type TutorSource = "gemini" | "lovable" | "offline" | "self";

export function tutorSourceLabel(source: TutorSource) {
  if (source === "self") return "Self-reported";
  if (source === "offline") return "On-device prompt";
  if (source === "lovable") return "Lovable AI";
  return "Gemini";
}

export interface LogEntry {
  id: string;
  createdAt: string;
  step: StepKey;
  sectionId: string;
  sectionTitle: string;
  source: TutorSource;
  tool: string;
  purpose: string;
  studentRequest: string;
  draftExcerpt: string;
  quotedPhrase: string;
  response: string;
  why: string;
  nextAction: string;
  label: string;
  disposition: Disposition | null;
  changeNote: string;
  beforeText: string;
  afterText: string;
  included: boolean;
  includeExcerpt: boolean;
  includeResponse: boolean;
  includeNote: boolean;
  includeRevision: boolean;
}

export interface CitationLink {
  citation: string;
  sourceId: string;
}

export interface ArchivedDraft {
  id: string;
  title: string;
  text: string;
  archivedAt: string;
}

export interface RevisionSnapshot {
  before: string;
  capturedAt: string;
}

export interface Project {
  version: 1;
  title: string;
  assignmentPrompt: string;
  researchQuestion: string;
  style: CitationStyle;
  wordGoal: number;
  customOrder: string[] | null;
  brainstormDoc: string;
  mindNodes: MindNode[];
  researchNotes: string;
  sources: SourceRecord[];
  claim: string;
  sections: OutlineSection[];
  drafts: Record<string, string>;
  instructorFeedback: string;
  revisionPriority: string;
  revisionPass: "argument" | "sentences";
  snapshots: Record<string, RevisionSnapshot>;
  citationLinks: CitationLink[];
  archivedDrafts: ArchivedDraft[];
  log: LogEntry[];
  updatedAt: string;
}

export interface StepMeta {
  label: string;
  index: string;
  blurb: string;
}

export const STEP_META: Record<StepKey, StepMeta> = {
  brainstorm: {
    label: "Brainstorm",
    index: "01",
    blurb: "Press on the ideas you already have, and decide which one to keep.",
  },
  research: {
    label: "Research",
    index: "02",
    blurb: "Notes on one side, the sources you actually have on the other.",
  },
  outline: {
    label: "Outlining",
    index: "03",
    blurb: "A working question, then sections a reader can tell apart.",
  },
  draft: {
    label: "Rough draft",
    index: "04",
    blurb: "Each outline section keeps its own page.",
  },
  revise: {
    label: "Revise and edit",
    index: "05",
    blurb: "Look at the argument first. Then the sentences. Edits return to the draft.",
  },
  format: {
    label: "Formatting",
    index: "06",
    blurb: "Style, in-text citations, and the reference details still missing.",
  },
};

export const HELP_CHIPS: Record<StepKey, { id: string; label: string; request: string }[]> = {
  brainstorm: [
    {
      id: "compare",
      label: "Compare my ideas",
      request: "Help me compare the ideas already on this page and narrow them.",
    },
    {
      id: "assumption",
      label: "Challenge an assumption",
      request: "What assumption am I making, and what is the tradeoff if I keep it?",
    },
    {
      id: "narrow",
      label: "Narrow the question",
      request: "Help me narrow this to a question I could actually investigate.",
    },
  ],
  research: [
    {
      id: "gap",
      label: "Find a gap",
      request: "Where is the gap in what I have gathered: a missing perspective, or a missing kind of evidence?",
    },
    {
      id: "compare",
      label: "Compare these sources",
      request: "Compare what these sources studied, what they found, and why those findings might differ.",
    },
    {
      id: "search",
      label: "Suggest search terms",
      request: "Suggest search terms I can try, based only on the sources already here.",
    },
  ],
  outline: [
    {
      id: "order",
      label: "Check the order",
      request: "Does this order make sense for a reader? If there is a real choice, show me two orders and the tradeoff.",
    },
    {
      id: "missing",
      label: "Find a missing step",
      request: "Is a step in the argument missing?",
    },
    {
      id: "repeat",
      label: "Look for a repeated point",
      request: "Do any sections promise the same point?",
    },
  ],
  draft: [
    {
      id: "start",
      label: "Getting started",
      request: "Help me get started on this section without writing it for me.",
    },
    {
      id: "evidence",
      label: "Explaining evidence",
      request: "Help me explain how the evidence supports the claim in this section.",
    },
    {
      id: "connect",
      label: "Connecting paragraphs",
      request: "Help me connect this paragraph to the one before it.",
    },
    {
      id: "model",
      label: "Show a move, other topic",
      request: "Show the move I need with an example on a different topic, so I can try it myself.",
    },
  ],
  revise: [
    {
      id: "instructor",
      label: "Use the instructor note",
      request: "Turn the instructor feedback into a practical task for this passage.",
    },
    {
      id: "argument",
      label: "Check the argument",
      request: "Review the argument, evidence, and organization.",
    },
    {
      id: "sentences",
      label: "Check the sentences",
      request: "Look at sentence clarity, grammar, and mechanics.",
    },
  ],
  format: [
    {
      id: "match",
      label: "Match this citation",
      request: "Help me match an in-text citation to a saved source.",
    },
    {
      id: "missing",
      label: "Missing details",
      request: "Which citation details are missing, and which ones change the entry?",
    },
    {
      id: "kind",
      label: "What kind of source is this?",
      request: "Help me identify the source type and the details that affect its citation.",
    },
  ],
};

export function emptySource(): SourceRecord {
  return {
    id: "",
    origin: "manual",
    kind: "journal",
    title: "",
    authors: "",
    year: "",
    container: "",
    volume: "",
    issue: "",
    pages: "",
    publisher: "",
    doi: "",
    url: "",
    accessed: "",
    abstract: "",
    notes: "",
    fileName: "",
  };
}
