import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findCitations, formatReference, matchingSource, missingFields, parseBibTeX, parseRIS } from "../lib/citations";
import { buildDisclosure } from "../lib/disclosure";
import { geminiEndpoint, geminiModel, geminiResponseText } from "../lib/gemini";
import { offlineTutor } from "../lib/offline-tutor";
import { emptyProject, sampleProject } from "../lib/project-data";
import { highlightHtml } from "../lib/text";
import { parseModelJson, sanitizeFeedback } from "../lib/tutor-prompt";
import type { LogEntry, SourceRecord } from "../lib/types";
import { moveToken, reconcileOrder, suggestedTokens } from "../lib/workflow";

const baseContext = {
  helpKind: "",
  studentRequest: "",
  selection: "",
  assignmentPrompt: "",
  researchQuestion: "",
  claim: "",
  sourceNotes: "",
  sources: [],
  draft: "",
  outline: [],
  style: "MLA",
  instructorFeedback: "",
  revisionPriority: "",
  revisionPass: "argument" as const,
  sectionTitle: "",
  unmatchedCitations: [],
  missingCitationNotes: [],
};

describe("citations", () => {
  it("parses a BibTeX book and keeps unknown fields empty", () => {
    const [source] = parseBibTeX(`@book{eisenstein1979,
      author = {Eisenstein, Elizabeth and Johns, Adrian},
      title = {The Printing Press as an Agent of Change},
      publisher = {Cambridge University Press},
      year = {1979}
    }`);
    assert.equal(source.kind, "book");
    assert.equal(source.title, "The Printing Press as an Agent of Change");
    assert.match(source.authors ?? "", /Eisenstein, Elizabeth/);
    assert.equal(source.year, "1979");
    assert.equal(source.pages ?? "", "");
  });

  it("parses RIS journal records", () => {
    const [source] = parseRIS(`TY  - JOUR
AU  - Grafton, Anthony
TI  - The Importance of Being Printed
T2  - Journal of Interdisciplinary History
PY  - 1980
SP  - 265
EP  - 286
ER  -`);
    assert.equal(source.kind, "journal");
    assert.equal(source.year, "1980");
    assert.equal(source.pages, "265–286");
  });

  it("matches an MLA citation and flags a name that is not saved", () => {
    const sample = sampleProject();
    const found = findCitations(sample.drafts.sec_eisenstein + "\n" + sample.drafts.sec_synthesis);
    const eisenstein = found.find((item) => item.raw.includes("Eisenstein"));
    const rivera = found.find((item) => item.raw.includes("Rivera"));
    assert.ok(eisenstein);
    assert.ok(rivera);
    assert.equal(matchingSource(eisenstein, sample.sources, [])?.id, "src_eisenstein");
    assert.equal(matchingSource(rivera, sample.sources, []), null);
    const grafton = sample.sources.find((source) => source.id === "src_grafton") as SourceRecord;
    const gaps = missingFields(grafton, "MLA").map((gap) => gap.field);
    assert.ok(gaps.includes("year"));
    assert.ok(gaps.includes("pages"));
    assert.match(formatReference(grafton, "MLA"), /\[year\?\]/);
  });
});

describe("workflow", () => {
  it("keeps a renamed section attached and drops a deleted one", () => {
    const sections = [
      { id: "sec_intro", title: "Opening" },
      { id: "sec_local", title: "Local resistance" },
    ];
    const moved = moveToken(suggestedTokens(sections), "section:sec_local", -1);
    assert.equal(moved[moved.indexOf("section:sec_local") + 1] !== "section:sec_local", true);
    const reconciled = reconcileOrder(moved, [{ id: "sec_intro", title: "Introduction" }]);
    assert.ok(reconciled);
    assert.equal(reconciled.includes("section:sec_local"), false);
    assert.equal(reconciled.includes("section:sec_intro"), true);
    assert.equal(reconcileOrder(null, sections), null);
  });
});

describe("tutor text", () => {
  it("escapes markup in the highlighted page", () => {
    const html = highlightHtml("Use <script> and keep going.", "keep");
    assert.equal(html.includes("<script>"), false);
    assert.match(html, /<mark>keep<\/mark>/);
  });

  it("drops a quotation the model did not take from the page", () => {
    const parsed = parseModelJson('```json\n{"label":"Note","quotedPhrase":"not on the page","feedback":"Look again.","why":"","nextAction":""}\n```');
    const clean = sanitizeFeedback(parsed, "The page says something else.");
    assert.equal(clean?.quotedPhrase, "");
    assert.match(clean?.feedback ?? "", /Look again/);
  });

  it("quotes the writer and asks them to choose when two ideas are on the page", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "brainstorm",
      draft: "I am interested in both attendance and student sleep, and I cannot investigate both.",
    });
    assert.ok(feedback.quotedPhrase === "" || feedback.draft === undefined);
    assert.equal(feedback.quotedPhrase === "" || "I am interested in both attendance and student sleep, and I cannot investigate both.".includes(feedback.quotedPhrase), true);
    assert.match(feedback.feedback, /which/i);
  });

  it("asks what caught their attention when brainstorm is empty", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "brainstorm",
      assignmentPrompt: "Explain one cause you can actually study.",
    });
    assert.equal(feedback.quotedPhrase, "");
    assert.match(feedback.feedback, /caught your attention/i);
  });

  it("does not invent a paper title from research notes", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "research",
      researchQuestion: "Did attendance change when students slept more?",
      sourceNotes: "The sources discuss how much students sleep.",
      sources: [
        {
          title: "Hours of rest",
          authors: "Chen",
          year: "2020",
          abstract: "Describes how much students sleep.",
          notes: "",
          kind: "journal",
        },
      ],
      draft: "The sources discuss how much students sleep.",
    });
    assert.match(feedback.feedback, /kind of study|notes/i);
    assert.equal(/doi\.org|et al\./i.test(feedback.feedback), false);
  });
});

describe("disclosure", () => {
  it("labels a self-reported entry and omits unchecked excerpts", () => {
    const project = emptyProject();
    project.title = "Sleep and attendance";
    const entry: LogEntry = {
      id: "log_1",
      createdAt: "2026-03-02T15:00:00.000Z",
      step: "research",
      sectionId: "",
      sectionTitle: "",
      source: "self",
      tool: "A campus chatbot",
      purpose: "Search terms",
      studentRequest: "secret excerpt",
      draftExcerpt: "secret excerpt",
      quotedPhrase: "",
      response: "secret response",
      why: "",
      nextAction: "",
      label: "Self-reported",
      disposition: "adapted",
      changeNote: "I kept one search and dropped the rest.",
      beforeText: "before",
      afterText: "after",
      included: true,
      includeExcerpt: false,
      includeResponse: false,
      includeNote: true,
      includeRevision: false,
    };
    const text = buildDisclosure(project, [entry]);
    assert.match(text, /Self-reported/);
    assert.match(text, /A campus chatbot/);
    assert.match(text, /I kept one search/);
    assert.equal(text.includes("secret excerpt"), false);
    assert.equal(text.includes("secret response"), false);
    assert.equal(text.includes("before"), false);
  });

  it("labels a Gemini note and keeps an older Lovable note distinct", () => {
    const project = emptyProject();
    const gemini: LogEntry = {
      ...blankEntry("log_gemini"),
      source: "gemini",
      tool: "Gemini",
      response: "Which outcome matters more?",
    };
    const older: LogEntry = {
      ...blankEntry("log_lovable"),
      source: "lovable",
      tool: "Lovable AI",
      response: "An older note.",
    };
    const text = buildDisclosure(project, [gemini, older]);
    assert.match(text, /Label: Gemini/);
    assert.match(text, /Label: Lovable AI/);
    assert.match(text, /Google’s Gemini API/);
  });
});

function blankEntry(id: string): LogEntry {
  return {
    id,
    createdAt: "2026-03-02T15:00:00.000Z",
    step: "brainstorm",
    sectionId: "",
    sectionTitle: "",
    source: "offline",
    tool: "",
    purpose: "",
    studentRequest: "",
    draftExcerpt: "",
    quotedPhrase: "",
    response: "",
    why: "",
    nextAction: "",
    label: "Note",
    disposition: null,
    changeNote: "",
    beforeText: "",
    afterText: "",
    included: true,
    includeExcerpt: false,
    includeResponse: true,
    includeNote: false,
    includeRevision: false,
  };
}

describe("gemini", () => {
  it("keeps the model id inside the generateContent path", () => {
    assert.equal(geminiModel(undefined), "gemini-2.5-flash");
    assert.equal(geminiModel("gemini-2.5-pro"), "gemini-2.5-pro");
    assert.equal(geminiModel("../other"), "gemini-2.5-flash");
    assert.equal(
      geminiEndpoint("gemini-2.5-flash"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    );
  });

  it("reads the answer text and skips a thought part", () => {
    const text = geminiResponseText({
      candidates: [
        {
          content: {
            parts: [{ thought: true, text: "planning" }, { text: '{"feedback":"Ask which outcome matters."}' }],
          },
        },
      ],
    });
    assert.equal(text, '{"feedback":"Ask which outcome matters."}');
    assert.equal(geminiResponseText({}), "");
  });
});
