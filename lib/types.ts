export const STEPS = [
  "brainstorm",
  "research",
  "outline",
  "draft",
  "revise",
  "format",
] as const;

export type StepKey = (typeof STEPS)[number];

export interface WorkflowCard {
  id: string;
  step: StepKey;
  note: string;
}

/** A stretch of the workflow the writer goes through more than once. Repeats never share a step. */
export interface WorkflowRepeat {
  id: string;
  startId: string;
  endId: string;
  /** How many times to go back to the start, or null to repeat until the writer stops. */
  times: number | null;
  /** How many times the writer has gone back so far. */
  pass: number;
  /** False once the writer has stopped an open-ended repeat. */
  open: boolean;
}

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
  /** A short note about what the section is for. */
  note: string;
}

export interface MindNode {
  id: string;
  text: string;
  x: number;
  y: number;
  parentId: string | null;
}

/** A connection the writer drew between two ideas on the mind map. */
export interface MindLink {
  id: string;
  from: string;
  to: string;
}

export type Disposition = "used" | "adapted" | "unused";

export type TutorSource = "gemini" | "lovable" | "offline" | "self";

export function tutorSourceLabel(source: TutorSource) {
  if (source === "self") return "Self-reported";
  if (source === "offline") return "On-device prompt";
  if (source === "lovable") return "Lovable AI";
  return "Gemini";
}

/**
 * One suggestion from the tutor: a place in the page and why, and, when the allowed functions let
 * it, the words it proposes. The writer decides on each suggestion separately.
 */
export interface TutorPoint {
  /** Words copied exactly from the page. Empty only for an addition that has no place yet. */
  phrase: string;
  reason: string;
  /** `revise`: `suggestion` would replace `phrase`. `add`: it would go after `phrase`. Absent when the tutor only points. */
  kind?: "revise" | "add";
  /** The words the tutor proposes. */
  suggestion?: string;
  /** The function that covers this suggestion. */
  function?: TutorFunctionId;
  /** What the writer decided about it. */
  disposition?: Disposition;
  /** Set while the proposed words are in the page because the writer chose Use. */
  applied?: boolean;
  /** The writer's note on what they changed, kept for a suggestion they adapted. */
  note?: string;
}

export const TUTOR_POINT_LIMIT = 5;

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
  /** Places the tutor pointed at. Entries saved before this existed have none. */
  points?: TutorPoint[];
  response: string;
  why: string;
  nextAction: string;
  label: string;
  ruling: string;
  rulingAccepted: boolean;
  rulingFunction: TutorFunctionId | "";
  rulingVerdict: "true" | "false" | null;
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

/** One section of the draft as it was in a version: the formatted text, and the title it had then. */
export interface RevisionSection {
  id: string;
  title: string;
  text: string;
}

/** A version of the whole draft kept in the edit history. */
export interface RevisionVersion {
  id: string;
  savedAt: string;
  /** `saved`: the writer saved it. `auto`: kept while they revised. `restore`: kept just before a restore. */
  kind: "saved" | "auto" | "restore";
  /** The writer's note for this version. A saved version starts with the revision priority. */
  note: string;
  sections: RevisionSection[];
}

export const TUTOR_FUNCTIONS = [
  {
    id: "surface",
    label: "Surface suggestions",
    description: "Grammar, vocabulary, and local expression",
  },
  {
    id: "structural",
    label: "Structural suggestions",
    description: "Outlines, sequencing, and global organization",
  },
  {
    id: "idea",
    label: "Idea suggestions",
    description: "Claims, examples, perspectives, and content directions",
  },
  {
    id: "reasoning",
    label: "Reasoning suggestions",
    description: "Warrants, counterarguments, evidence interpretation, and argumentative logic",
  },
] as const;

export type TutorFunctionId = (typeof TUTOR_FUNCTIONS)[number]["id"];

export type TutorAllowance = Record<TutorFunctionId, boolean>;

export const DEFAULT_TUTOR_ALLOWANCE: TutorAllowance = {
  surface: true,
  structural: false,
  idea: false,
  reasoning: false,
};

export const OFFLOADING_WARNING = "Be careful of offloading vital parts of the writing process to AI!";

export interface Project {
  version: 1;
  id: string;
  title: string;
  writingFor: string;
  helpOn: string;
  tutorAllowance: TutorAllowance;
  tutorBypass: TutorFunctionId[];
  assignmentPrompt: string;
  researchQuestion: string;
  style: CitationStyle;
  wordGoal: number;
  customOrder: string[] | null;
  workflow: WorkflowCard[] | null;
  workflowRepeats: WorkflowRepeat[];
  brainstormDoc: string;
  mindNodes: MindNode[];
  mindLinks: MindLink[];
  researchNotes: string;
  sources: SourceRecord[];
  claim: string;
  sections: OutlineSection[];
  drafts: Record<string, string>;
  revisionPriority: string;
  snapshots: Record<string, RevisionSnapshot>;
  /** The edit history of the draft, newest first. */
  revisions: RevisionVersion[];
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
    blurb:
      "Before drafting, come up with as many ideas as you can, without sorting good from bad yet. A list, a diagram, or writing whatever comes to mind all count.",
  },
  research: {
    label: "Research",
    index: "02",
    blurb:
      "Writers choose a topic and gather what an assignment requires before the paper has a shape. This step holds the sources and notes that work depends on.",
  },
  outline: {
    label: "Outline",
    index: "03",
    blurb:
      "Plan the structure that will carry your ideas and meet the assignment. Many writers start with an introduction, a body, and a conclusion, then fill that skeleton in.",
  },
  draft: {
    label: "Rough draft",
    index: "04",
    blurb:
      "A rough draft is still in progress. It should show a clear direction and include the major parts of the paper, and it does not need to be perfect.",
  },
  revise: {
    label: "Revise and edit",
    index: "05",
    blurb:
      "Revision looks at your topic, your ideas, your audience, and how the writing is organized. Editing then takes care of grammar, awkward phrases, and other small errors.",
  },
  format: {
    label: "Polish and format",
    index: "06",
    blurb:
      "Polishing means checking grammar, spelling, punctuation, and sentences that do not yet make sense. Here that last pass also includes citation style and any reference details still missing.",
  },
};

export const WRITING_PROCESS_SOURCE = {
  authors: "Purdue Online Writing Lab",
  title: "Stages of the Writing Process",
  site: "Purdue OWL",
  institution: "Purdue University",
  url: "https://owl.purdue.edu/owl/multilingual/multilingual_students/key_concepts_for_writing_in_north_american_colleges/stages_of_the_writing_process.html",
  accessed: "8 Dec. 2026",
} as const;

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
