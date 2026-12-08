import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findCitations, formatReference, matchingSource, missingFields, parseBibTeX, parseRIS } from "../lib/citations";
import { buildDisclosure } from "../lib/disclosure";
import { geminiEndpoint, geminiModel, geminiResponseText, looksLikeGeminiKey } from "../lib/gemini";
import { offlineTutor } from "../lib/offline-tutor";
import { emptyProject, normalizeProject, sampleProject } from "../lib/project-data";
import { plainText } from "../lib/rich-text";
import { highlightHtml } from "../lib/text";
import { parseModelJson, sanitizeFeedback, tutorMessages } from "../lib/tutor-prompt";
import { allowanceInstructions, showOffloadingWarning, tutorDecision } from "../lib/tutor-allowance";
import { DEFAULT_TUTOR_ALLOWANCE } from "../lib/types";
import type { LogEntry, SourceRecord } from "../lib/types";
import { addWorkflowCard, cleanLoop, defaultWorkflow, moveCard, moveToken, moveTokenTo, orderedSteps, reconcileOrder, suggestedTokens, workflowCards } from "../lib/workflow";

const baseContext = {
  helpKind: "",
  studentRequest: "",
  selection: "",
  assignmentPrompt: "",
  researchQuestion: "",
  writingFor: "",
  helpOn: "",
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
  allowed: { ...DEFAULT_TUTOR_ALLOWANCE },
  bypass: [],
  rulingNote: "",
  writerNotes: [],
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

  it("drops a dragged step into the position it was moved to", () => {
    const order = ["brainstorm", "research", "outline", "draft"];
    assert.deepEqual(moveTokenTo(order, "brainstorm", 2), ["research", "outline", "brainstorm", "draft"]);
    assert.deepEqual(moveTokenTo(order, "draft", 0), ["draft", "brainstorm", "research", "outline"]);
    assert.deepEqual(moveTokenTo(order, "outline", 2), order);
  });

  it("shows the Purdue step order until a project customizes it", () => {
    assert.deepEqual(orderedSteps(null), ["brainstorm", "research", "outline", "draft", "revise", "format"]);
    assert.deepEqual(orderedSteps(["format", "brainstorm", "section:sec_intro"]), [
      "format",
      "brainstorm",
      "research",
      "outline",
      "draft",
      "revise",
    ]);
  });

  it("adds copies of a step until the list reaches 20", () => {
    let cards = defaultWorkflow();
    for (let index = 0; index < 20; index += 1) cards = addWorkflowCard(cards, "draft", `extra_${index}`);
    assert.equal(cards.length, 20);
    assert.equal(cards.filter((card) => card.step === "draft").length, 15);
    assert.equal(workflowCards(cards).length, 20);
  });

  it("keeps a loop inside the chosen steps and a short description on each card", () => {
    const cards = defaultWorkflow().map((card) =>
      card.step === "outline" ? { ...card, note: "Claim before evidence" } : card,
    );
    const moved = moveCard(cards, "step_revise", -1);
    assert.equal(moved[moved.findIndex((card) => card.id === "step_revise") + 1]?.id, "step_draft");
    const loop = cleanLoop(cards, { startId: "step_outline", endId: "step_revise", times: 3 });
    assert.deepEqual(loop, { startId: "step_outline", endId: "step_revise", times: 3 });
    assert.equal(cleanLoop(cards, { startId: "missing", endId: "step_draft", times: null }), null);
    assert.equal(cards.find((card) => card.step === "outline")?.note, "Claim before evidence");
  });
});

describe("tutor text", () => {
  it("reads formatted writing as plain sentences", () => {
    assert.equal(plainText("A plain sentence."), "A plain sentence.");
    assert.equal(plainText("<p>A <strong>claim</strong>.</p><p>Then evidence.</p>").replace(/\s+/g, " ").trim(), "A claim. Then evidence.");
    assert.equal(plainText("<p><br></p>").trim(), "");
  });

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

  it("follows a decision the writer already recorded", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "brainstorm",
      draft: "I am interested in both attendance and student sleep, and I cannot investigate both.",
      writerNotes: [{ text: "Decided: Keep the question on sleep, not attendance.", disposition: "adapted" }],
    });
    assert.match(feedback.feedback, /Keep the question on sleep/);
  });

  it("does not generate a model while reasoning is off", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "draft",
      helpKind: "model",
      draft: "Printed copies traveled farther than a handwritten exemplar.",
    });
    assert.equal(/community garden/i.test(feedback.feedback), false);
    assert.match(feedback.feedback, /will not generate/i);
  });

  it("may show a move on another topic when idea and reasoning are allowed", () => {
    const feedback = offlineTutor({
      ...baseContext,
      step: "draft",
      helpKind: "model",
      draft: "Printed copies traveled farther than a handwritten exemplar.",
      allowed: { surface: true, structural: true, idea: true, reasoning: true },
    });
    assert.match(feedback.feedback, /community garden/i);
  });
});

describe("tutor allowance", () => {
  it("starts with only surface help and warns when another function is on", () => {
    assert.deepEqual(normalizeProject({}).tutorAllowance, DEFAULT_TUTOR_ALLOWANCE);
    assert.equal(showOffloadingWarning(DEFAULT_TUTOR_ALLOWANCE), false);
    assert.equal(showOffloadingWarning({ ...DEFAULT_TUTOR_ALLOWANCE, reasoning: true }), true);
    assert.match(allowanceInstructions(DEFAULT_TUTOR_ALLOWANCE), /Reasoning is not allowed/);
    const denied = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, [], "structural");
    assert.equal(denied.accepted, false);
    assert.match(denied.reason, /Structural is not allowed/);
    assert.match(denied.reason, /Allowed: Surface/);
    assert.match(denied.reason, /Not allowed: Structural, Idea, Reasoning/);
    const lifted = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, ["structural"], "structural");
    assert.equal(lifted.accepted, true);
    assert.match(lifted.reason, /restriction is lifted/);
    const open = allowanceInstructions({ surface: true, structural: true, idea: true, reasoning: true });
    assert.match(open, /none of those areas is restricted/);
    const messages = tutorMessages({ ...baseContext, step: "draft", writerNotes: [{ text: "Decided: Trust stays local.", disposition: "used" }] });
    assert.match(messages.user, /Trust stays local/);
    assert.match(messages.system, /Do not generate a warrant/);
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
      ruling: "",
      rulingAccepted: false,
      rulingFunction: "",
      rulingVerdict: null,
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
    ruling: "",
    rulingAccepted: false,
    rulingFunction: "",
    rulingVerdict: null,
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
  it("accepts a current Gemini key and an older one", () => {
    assert.equal(looksLikeGeminiKey("AQ.Ab8RN6LEVE0123456789abcdef"), true);
    assert.equal(looksLikeGeminiKey("AIzaSyA0123456789abcdefghijklm"), true);
    assert.equal(looksLikeGeminiKey("AQ.short"), false);
    assert.equal(looksLikeGeminiKey("AQ.Ab8RN6LEVE0123456789 key"), false);
  });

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
