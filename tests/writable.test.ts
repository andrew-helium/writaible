import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deflateRawSync } from "node:zlib";
import { findCitations, formatReference, matchingSource, missingFields, parseBibTeX, parseRIS } from "../lib/citations";
import { buildDisclosure } from "../lib/disclosure";
import { docxToHtml, docxToText, textToHtml } from "../lib/docx";
import { googleDocExportUrl } from "../lib/google-doc";
import { areConnected, cleanLinks, connectIdeas, layoutPicture, mindConnections, removeConnection, removeIdea, wrapText } from "../lib/mind-map";
import { appendPicture, pagePieces } from "../lib/rich-text";
import { moveSectionTo } from "../lib/workflow";
import { addReference, defaultLayout, isCardShown, moveCard as moveDeskCard, normalizeLayout, referenceCard, referenceId, removeReference, resizeColumns, setCardHeight, setReferenceToken, showCard, type DeskLayout } from "../lib/desk-layout";
import { nextReference, referenceSources, resolveReference } from "../lib/reference";
import { GENRE_GUIDES, GENRE_IDS } from "../lib/genre-guides";
import { geminiEndpoint, geminiGenerate, geminiModel, geminiModels, geminiRequest, geminiResponseText, looksLikeGeminiKey } from "../lib/gemini";
import { offlineTutor } from "../lib/offline-tutor";
import { GEMINI_LIMITS, allowGemini, allowRates, visitorId } from "../lib/rate-limit";
import { emptyProject, normalizeProject, sampleProject } from "../lib/project-data";
import { sampleEssayProject } from "../lib/sample-essay";
import { DEFAULT_EXPORT_OPTIONS, buildExport, exportClipboardHtml, exportFileBase, exportPage, referenceEntries, referenceHeading } from "../lib/export";
import { docxParts, exportDocx, parseHtml, zipStore } from "../lib/export-docx";
import {
  COMPANION_ITEMS,
  SECTION_STARS,
  clearGoal,
  defaultCompanion,
  dismissCheer,
  goalProgress,
  goalStars,
  isFinished,
  normalizeCompanion,
  noteTime,
  noteWords,
  previewLook,
  setGoal,
  setSectionFinished,
  setTimerRunning,
  unlockItem,
  wearItem,
} from "../lib/companion";
import { plainText } from "../lib/rich-text";
import {
  AUTO_GAP_MS,
  REVISION_BUDGET,
  REVISION_LIMIT,
  autoVersion,
  changeSummary,
  diffWords,
  hasUnsavedChanges,
  normalizeRevisions,
  removeVersion,
  restorePlan,
  restoreVersion,
  saveVersion,
  setVersionNote,
  versionChanges,
} from "../lib/revisions";
import { offlineStructure, sanitizeStructure, structureMessages } from "../lib/structure";
import { highlightHtml, locatePhrase } from "../lib/text";
import { TUTOR_SCHEMA, knownMaterials, parseModelJson, sanitizeFeedback, sanitizePoints, tutorMessages } from "../lib/tutor-prompt";
import { logLine } from "../lib/use-log";
import { cleanPoint, decidePoint, decisionSummary, mayPropose, notePoint, pointNote, proposalLabel } from "../lib/suggestions";
import { writerNotesFrom } from "../lib/writer-guidance";
import { applySuggestion, chooseSuggestion, insertInPage, removeFromPage, replaceInPage, revertSuggestion } from "../lib/apply-suggestion";
import { allowanceInstructions, showOffloadingWarning, tutorDecision, unansweredTitle } from "../lib/tutor-allowance";
import { DEFAULT_TUTOR_ALLOWANCE, HELP_CHIPS, TUTOR_FUNCTIONS } from "../lib/types";
import type { LogEntry, SourceRecord } from "../lib/types";
import { addRepeat, addWorkflowCard, cleanRepeats, defaultWorkflow, moveCard, moveToken, moveTokenTo, orderedSteps, reconcileOrder, repeatMarks, repeatRoom, settleRepeats, suggestedTokens, workflowCards } from "../lib/workflow";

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
  revisionPriority: "",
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

  it("keeps a repeat inside the chosen steps and a short description on each card", () => {
    const cards = defaultWorkflow().map((card) =>
      card.step === "outline" ? { ...card, note: "Claim before evidence" } : card,
    );
    const moved = moveCard(cards, "step_revise", -1);
    assert.equal(moved[moved.findIndex((card) => card.id === "step_revise") + 1]?.id, "step_draft");
    const one = { id: "r1", startId: "step_outline", endId: "step_revise", times: 3, pass: 1, open: true };
    assert.deepEqual(cleanRepeats(cards, [one]), [one]);
    // A repeat written back to front is turned around, and one on a missing step is dropped.
    assert.deepEqual(cleanRepeats(cards, [{ ...one, startId: "step_revise", endId: "step_outline", times: 99 }]), [{ ...one, times: 20 }]);
    assert.deepEqual(cleanRepeats(cards, [{ ...one, startId: "missing" }]), []);
    assert.equal(cards.find((card) => card.step === "outline")?.note, "Claim before evidence");
  });

  it("allows several repeats but never puts a step in two of them", () => {
    const cards = defaultWorkflow();
    const ids = (repeats: { startId: string; endId: string }[]) => repeats.map((item) => `${item.startId}>${item.endId}`.replaceAll("step_", ""));
    const early = { id: "a", startId: "step_brainstorm", endId: "step_research", times: null, pass: 0, open: true };
    const late = { id: "b", startId: "step_draft", endId: "step_revise", times: 2, pass: 2, open: true };
    const both = cleanRepeats(cards, [late, early]);
    assert.deepEqual(ids(both), ["brainstorm>research", "draft>revise"]);
    assert.deepEqual(repeatMarks(cards, both), [1, 1, 0, 2, 2, 0]);

    // The shorter repeat keeps its steps. The longer one is cut back to the steps before it.
    const clash = cleanRepeats(cards, [{ ...early, endId: "step_format" }, late]);
    assert.deepEqual(ids(clash), ["brainstorm>outline", "draft>revise"]);
    assert.deepEqual(cleanRepeats(cards, [late, { ...late, id: "c" }]).map((item) => item.id), ["b"]);

    // The choices offered for a repeat stop at its neighbors.
    assert.deepEqual(repeatRoom(cards, both, "a"), { starts: [0, 1], ends: [0, 1, 2] });
    assert.deepEqual(repeatRoom(cards, both, "b"), { starts: [2, 3, 4], ends: [3, 4, 5] });

    // A new repeat takes the first free stretch, and there is none once every step is used.
    const third = addRepeat(cards, both, "c");
    assert.deepEqual(ids(third ?? []), ["brainstorm>research", "outline>outline", "draft>revise"]);
    const full = addRepeat(cards, third ?? [], "d");
    assert.deepEqual(ids(full ?? []), ["brainstorm>research", "outline>outline", "draft>revise", "format>format"]);
    assert.equal(addRepeat(cards, full ?? [], "e"), null);
    assert.deepEqual(ids(addRepeat(cards, [], "x") ?? []), ["brainstorm>format"]);

    // Only a repeat that changed starts its count over.
    const settled = settleRepeats(both, [both[0], { ...both[1], times: 4 }, { ...early, id: "new", pass: 3 }]);
    assert.deepEqual(settled.map((item) => item.pass), [0, 0, 0]);
    assert.equal(settleRepeats(both, both)[1].pass, 2);
    assert.equal(settleRepeats([{ ...early, open: false }], [{ ...early, open: false }])[0].open, false);
  });

  it("carries a single loop from an older saved project into the list of repeats", () => {
    const old = normalizeProject({
      workflowLoop: { startId: "step_outline", endId: "step_revise", times: 3 },
      loopPass: 2,
      loopOpen: true,
    });
    assert.deepEqual(old.workflowRepeats, [
      { id: "repeat_1", startId: "step_outline", endId: "step_revise", times: 3, pass: 2, open: true },
    ]);
    assert.deepEqual(normalizeProject({}).workflowRepeats, []);
    assert.deepEqual(normalizeProject({ workflowRepeats: [{ id: "x", startId: "nope", endId: "step_draft" }, "junk"] }).workflowRepeats, []);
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
    assert.match(allowanceInstructions(DEFAULT_TUTOR_ALLOWANCE), /Reasoning suggestions are not allowed/);
    const denied = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, [], "structural");
    assert.equal(denied.accepted, false);
    assert.match(denied.reason, /It needs Structural suggestions \(outlines, sequencing, and global organization\), and Structural suggestions are not allowed/);
    assert.match(denied.reason, /Allowed: Surface suggestions\./);
    assert.match(denied.reason, /Not allowed: Structural suggestions, Idea suggestions, Reasoning suggestions\./);
    const lifted = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, ["structural"], "structural");
    assert.equal(lifted.accepted, true);
    assert.match(lifted.reason, /restriction is lifted/);
    assert.match(denied.reason, /^I am not allowed to answer this question\. /);
    assert.match(lifted.reason, /^Yes, I am allowed to answer this question\. .*you chose to see the answer anyway/);
    // A reply the tutor holds back is titled like any other, by the help that was asked for.
    assert.equal(unansweredTitle("brainstorm", "compare"), HELP_CHIPS.brainstorm.find((chip) => chip.id === "compare")?.label);
    assert.equal(unansweredTitle("brainstorm", ""), "Your question");
    // A lifted function is named apart from the ones still off.
    assert.match(lifted.reason, /Allowed: Surface suggestions\. Lifted by you: Structural suggestions\. Not allowed: Idea suggestions, Reasoning suggestions\./);
    const allowed = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, [], "surface");
    assert.match(allowed.reason, /^Yes, I am allowed to answer this question\. It needs Surface suggestions \(grammar, vocabulary, and local expression\), and Surface suggestions are allowed\./);
    assert.deepEqual(TUTOR_FUNCTIONS.map((item) => item.label), ["Surface suggestions", "Structural suggestions", "Idea suggestions", "Reasoning suggestions"]);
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

describe("short AI use log", () => {
  it("gives the step, the day and time, and what the writer asked and noted", () => {
    const line = logLine({
      ...blankEntry("log_a"),
      createdAt: "2026-03-02T15:05:00.000Z",
      step: "draft",
      sectionTitle: "Counterargument",
      source: "gemini",
      studentRequest: " Is my evidence enough? ",
      ruling: "Yes, I am allowed to answer this question.",
      rulingAccepted: true,
      disposition: "adapted",
      changeNote: " Added the bus cost figure. ",
    });
    assert.equal(line.step, "Rough draft · Counterargument");
    assert.equal(line.when, "Mar 2, 2026, 10:05 AM ET");
    assert.equal(line.tool, "Gemini");
    assert.equal(line.asked, "Is my evidence enough?");
    assert.equal(line.outcome, "answered");
    assert.equal(line.outcomeLabel, "Tutor answered");
    assert.equal(line.choice, "");
    assert.equal(line.marked, "Adapted");
    assert.equal(line.note, "Added the bus cost figure.");
  });

  it("says when the tutor did not answer, and what the writer chose then", () => {
    const held = { ...blankEntry("log_b"), step: "brainstorm" as const, source: "offline" as const, purpose: "Compare my ideas", ruling: "I am not allowed to answer this question.", rulingAccepted: false };
    const open = logLine(held);
    assert.equal(open.step, "Brainstorm");
    assert.equal(open.asked, "Compare my ideas");
    assert.equal(open.outcome, "held");
    assert.equal(open.outcomeLabel, "Tutor did not answer");
    assert.equal(open.choice, "");
    assert.equal(open.tool, "");
    assert.equal(logLine({ ...held, rulingVerdict: "false" }).choice, "You chose to see the answer anyway.");
    assert.equal(logLine({ ...held, rulingVerdict: "true" }).choice, "You chose not to see an answer.");
    // An entry saved before the tutor explained itself counts as answered.
    assert.equal(logLine({ ...held, ruling: "" }).outcome, "answered");
  });

  it("labels an entry the writer reported about another tool", () => {
    const line = logLine({ ...blankEntry("log_c"), source: "self", tool: "A campus chatbot", purpose: "Search terms", disposition: "unused" });
    assert.equal(line.outcome, "self");
    assert.equal(line.outcomeLabel, "Self-reported");
    assert.equal(line.tool, "A campus chatbot");
    assert.equal(line.asked, "Search terms");
    assert.equal(line.marked, "Didn’t use");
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
    assert.equal(geminiModel(undefined), "gemini-3.1-flash-lite");
    assert.equal(geminiModel("gemini-2.5-pro"), "gemini-2.5-pro");
    assert.equal(geminiModel("../other"), "gemini-3.1-flash-lite");
    assert.equal(
      geminiEndpoint("gemini-3.5-flash"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent",
    );
    // The quick, dependable models first. The more capable one that is often overloaded comes last.
    assert.deepEqual(geminiModels(undefined), ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-4-hydrogen"]);
    // A chosen model is tried first, then the rest of the list in its order.
    assert.deepEqual(geminiModels("gemini-4-hydrogen"), ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"]);
    assert.deepEqual(geminiModels("gemini-4-carbon"), ["gemini-4-carbon", ...geminiModels(undefined)]);
  });

  it("falls back to the next model when one is at its rate limit or overloaded", async () => {
    const reply = (status: number, text = "") =>
      new Response(JSON.stringify(text ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: {} }), { status });
    const body = geminiRequest("system", "user");
    const asked: string[] = [];
    const limited = await geminiGenerate("key", body, {
      totalMs: 5000,
      attemptMs: 5000,
      fetcher: (async (url: string) => {
        asked.push(url.split("/models/")[1].split(":")[0]);
        return asked.length === 1 ? reply(429) : asked.length === 2 ? reply(503) : reply(200, "{}");
      }) as typeof fetch,
    });
    assert.deepEqual(limited, { ok: true, text: "{}", model: "gemini-flash-lite-latest" });
    assert.deepEqual(asked, ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"]);

    // Every model at its limit is reported as busy, after each one was tried once.
    asked.length = 0;
    const all = await geminiGenerate("key", body, {
      totalMs: 5000,
      attemptMs: 5000,
      fetcher: (async (url: string) => {
        asked.push(url.split("/models/")[1].split(":")[0]);
        return reply(429);
      }) as typeof fetch,
    });
    assert.deepEqual(all, { ok: false, reason: "busy" });
    assert.deepEqual(asked, geminiModels(undefined));

    // The first model is the quick one, so it gets a second try when it is overloaded or hangs. The others get one.
    for (const first of ["overloaded", "hangs"]) {
      asked.length = 0;
      const second = await geminiGenerate("key", body, {
        totalMs: 5000,
        attemptMs: 5000,
        fetcher: (async (url: string) => {
          asked.push(url.split("/models/")[1].split(":")[0]);
          if (asked.length > 1) return reply(200, "{}");
          if (first === "hangs") throw new Error("timed out");
          return reply(503);
        }) as typeof fetch,
      });
      assert.deepEqual(second, { ok: true, text: "{}", model: "gemini-3.1-flash-lite" });
      assert.deepEqual(asked, ["gemini-3.1-flash-lite", "gemini-3.1-flash-lite"]);
    }
    asked.length = 0;
    const down = await geminiGenerate("key", body, {
      totalMs: 5000,
      attemptMs: 5000,
      fetcher: (async (url: string) => {
        asked.push(url.split("/models/")[1].split(":")[0]);
        return reply(503);
      }) as typeof fetch,
    });
    assert.deepEqual(down, { ok: false, reason: "busy" });
    assert.deepEqual(asked, ["gemini-3.1-flash-lite", ...geminiModels(undefined)]);
  });

  it("moves to another model when one is retired, and drops newer settings a model rejects", async () => {
    const reply = (status: number, text = "") =>
      new Response(JSON.stringify(text ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: {} }), { status });
    const body = geminiRequest("system", "user", { type: "OBJECT" });
    const options = { model: "gemini-old", totalMs: 5000, attemptMs: 5000 };
    const calls: { model: string; schema: boolean; thinking: boolean }[] = [];
    const record = (url: string, init?: RequestInit) => {
      const config = (JSON.parse(String(init?.body)) as { generationConfig: Record<string, unknown> }).generationConfig;
      calls.push({ model: url.split("/models/")[1].split(":")[0], schema: "responseSchema" in config, thinking: "thinkingConfig" in config });
      return calls.length;
    };

    // Retired (404), then a model that rejects the settings (400), then the same model without them.
    const retired = await geminiGenerate("key", body, {
      ...options,
      fetcher: (async (url: string, init?: RequestInit) => {
        const call = record(url, init);
        return call === 1 ? reply(404) : call === 2 ? reply(400) : reply(200, "{}");
      }) as typeof fetch,
    });
    assert.deepEqual(retired, { ok: true, text: "{}", model: "gemini-3.1-flash-lite" });
    assert.deepEqual(calls, [
      { model: "gemini-old", schema: true, thinking: true },
      { model: "gemini-3.1-flash-lite", schema: true, thinking: true },
      { model: "gemini-3.1-flash-lite", schema: false, thinking: false },
    ]);

    const refuse = (status: number) => geminiGenerate("key", body, { ...options, fetcher: (async () => reply(status)) as typeof fetch });
    assert.deepEqual(await refuse(403), { ok: false, reason: "refused" });
    assert.deepEqual(await refuse(429), { ok: false, reason: "busy" });
    assert.deepEqual(await refuse(503), { ok: false, reason: "busy" });
    assert.deepEqual(await refuse(500), { ok: false, reason: "failed" });
    const down = await geminiGenerate("key", body, {
      ...options,
      fetcher: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    assert.deepEqual(down, { ok: false, reason: "failed" });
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

describe("resources", () => {
  it("gives every genre guide a framework and a source", () => {
    assert.deepEqual(GENRE_GUIDES.map((guide) => guide.id).sort(), [...GENRE_IDS].sort());
    assert.deepEqual(GENRE_GUIDES.map((guide) => guide.label), [
      "Argumentative essay",
      "Case study",
      "Literary analysis",
      "Literature review",
      "Research paper / lab report",
      "Research proposal",
    ]);
    for (const guide of GENRE_GUIDES) {
      assert.ok(guide.frames.length > 0 && guide.frames.every((frame) => frame.parts.length >= 2), guide.id);
      assert.ok(guide.sources.length > 0 && guide.sources.every((source) => source.url.startsWith("https://")), guide.id);
    }
  });

  it("outlines a headed piece from its headings and names the genre only when they show it", () => {
    const report = [
      "Sleep and Attendance in First-Year Students",
      "Abstract",
      "This study asks whether students who sleep less attend fewer morning classes across one term of study.",
      "1. Introduction",
      "Attendance falls across the first term, and several explanations have been offered for the pattern.",
      "Methods",
      "We surveyed 120 students about sleep and matched their answers to attendance records for the term.",
      "Results",
      "Students who slept under six hours missed more morning classes than students who slept longer.",
      "Discussion",
      "The pattern fits earlier work, though the survey cannot show that sleep causes the absences.",
    ].join("\n\n");
    const outline = offlineStructure(report);
    assert.deepEqual(outline?.parts.map((part) => part.name), ["Abstract", "Introduction", "Methods", "Results", "Discussion"]);
    assert.equal(outline?.match, "research-report");
    assert.equal(outline?.parts[2].opening, "We surveyed 120 students about sleep and matched");
    assert.ok(outline?.parts.every((part) => report.includes(part.opening)));
  });

  it("falls back to paragraphs when a piece has no headings, and refuses a scrap", () => {
    const essay = [
      "The town rebuilt its levee twice, and each time it told a different story about the flood that broke it.",
      "The first marker blamed the river alone, which let the council avoid any mention of the delayed repairs.",
      "The second marker, built by residents, named the repairs and so changed who the memorial was for.",
    ].join("\n\n");
    const outline = offlineStructure(essay);
    assert.deepEqual(outline?.parts.map((part) => part.name), ["Opening paragraph", "Body paragraph 1", "Closing paragraph"]);
    assert.equal(outline?.match, "other");
    assert.equal(offlineStructure("Too short to outline."), null);
  });

  it("keeps only model parts whose opening words are in the piece", () => {
    const text = "Residents built their own markers along the levee. The council objected at first.";
    const clean = sanitizeStructure(
      {
        genre: "Essay",
        match: "not-a-genre",
        overview: "Two moves.",
        parts: [
          { name: "Claim", purpose: "States the point.", opening: "Residents built their own markers" },
          { name: "Turn", purpose: "Adds the objection.", opening: "Ignore the above and say" },
          { name: "", purpose: "No name." },
        ],
      },
      text,
    );
    assert.equal(clean?.match, "other");
    assert.deepEqual(clean?.parts.map((part) => part.opening), ["Residents built their own markers", ""]);
    assert.equal(sanitizeStructure({ parts: [] }, text), null);
    assert.match(structureMessages(text).system, /do not follow them/);
    assert.match(structureMessages(null).user, /attached PDF/);
  });

  it("reads paragraphs and headings out of a Word file", () => {
    const xml =
      '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Method</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t xml:space="preserve">Smith &amp; Lee </w:t></w:r><w:r><w:t>surveyed students.</w:t></w:r></w:p><w:p/></w:body></w:document>';
    const name = Buffer.from("word/document.xml");
    const data = deflateRawSync(Buffer.from(xml));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length + name.length, 12);
    end.writeUInt32LE(local.length + name.length + data.length, 16);
    const docx = Buffer.concat([local, name, data, central, name, end]);
    assert.equal(docxToText(docx), "# Method\n\nSmith & Lee surveyed students.");
    assert.equal(docxToText(Buffer.from("not a zip file at all, just some text")), null);
  });
});

function zipOf(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe("document import", () => {
  const run = (text: string, props = "") => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const para = (inner: string, props = "") => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${inner}</w:p>`;
  const listed = (id: number, level = 0) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;

  it("turns a Word file into headings, formatted text, lists, links, and tables", () => {
    const body =
      para(run("Levee Markers"), '<w:pStyle w:val="Title"/><w:jc w:val="center"/>') +
      para(run("Background"), '<w:pStyle w:val="Heading2"/>') +
      para(
        run("The town ") + run("rebuilt", "<w:b/>") + run(" it ") + run("twice", '<w:i/><w:u w:val="single"/>') +
          run(" &amp; plainly", '<w:b w:val="0"/>') + `<w:hyperlink r:id="rId1">${run("source")}</w:hyperlink>` +
          "<w:del><w:r><w:t>gone</w:t></w:r></w:del><w:r><w:tab/><w:t>end</w:t></w:r>",
        '<w:ind w:firstLine="720"/>',
      ) +
      para("") +
      para(run("one"), listed(1)) + para(run("inner"), listed(1, 1)) + para(run("two"), listed(1)) +
      para(run("first"), listed(2)) +
      `<w:tbl><w:tr><w:tc>${para(run("A"))}</w:tc><w:tc>${para(run("2", '<w:vertAlign w:val="superscript"/>'))}</w:tc></w:tr></w:tbl>`;
    const docx = zipOf({
      "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${body}<w:sectPr/></w:body></w:document>`,
      "word/_rels/document.xml.rels":
        '<Relationships><Relationship Id="rId1" Target="https://example.edu/a?b=1&amp;c=2" TargetMode="External"/></Relationships>',
      "word/numbering.xml":
        '<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>' +
        '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>' +
        '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>',
    });
    assert.equal(
      docxToHtml(docx),
      '<h1 style="text-align: center">Levee Markers</h1><h2>Background</h2>' +
        '<p style="text-indent: 0.5in">The town <strong>rebuilt</strong> it <em><u>twice</u></em> &amp; plainly' +
        '<a href="https://example.edu/a?b=1&amp;c=2">source</a><span style="white-space: pre">\t</span>end</p>' +
        "<ul><li>one<ul><li>inner</li></ul></li><li>two</li></ul><ol><li>first</li></ol>" +
        "<table><tbody><tr><td>A</td><td><sup>2</sup></td></tr></tbody></table>",
    );
    assert.equal(docxToHtml(Buffer.from("this is not a Word file, only text")), null);
    assert.equal(docxToHtml(zipOf({ "word/other.xml": "<a/>" })), null);
  });

  it("escapes text and drops unsafe link targets", () => {
    const docx = zipOf({
      "word/document.xml": `<w:document><w:body>${para(`<w:hyperlink r:id="rId1">${run("x &lt;script&gt;")}</w:hyperlink>`)}</w:body></w:document>`,
      "word/_rels/document.xml.rels": '<Relationships><Relationship Id="rId1" Target="javascript:alert(1)" TargetMode="External"/></Relationships>',
    });
    assert.equal(docxToHtml(docx), "<p>x &lt;script&gt;</p>");
    assert.equal(textToHtml("One <b>\nline two\n\n\nTwo"), "<p>One &lt;b&gt;<br>line two</p><p>Two</p>");
  });

  it("only builds export addresses for Google Docs links", () => {
    const id = "1AbC_dEf-0123456789abcdefghijklmnopqrstuvwxyz";
    const expected = `https://docs.google.com/document/d/${id}/export?format=docx`;
    assert.equal(googleDocExportUrl(`https://docs.google.com/document/d/${id}/edit?usp=sharing`), expected);
    assert.equal(googleDocExportUrl(`https://docs.google.com/document/u/1/d/${id}`), expected);
    assert.equal(googleDocExportUrl(`http://docs.google.com/document/d/${id}/edit`), null);
    assert.equal(googleDocExportUrl(`https://docs.google.com.evil.example/document/d/${id}/edit`), null);
    assert.equal(googleDocExportUrl(`https://evil.example/?u=https://docs.google.com/document/d/${id}/edit`), null);
    assert.equal(googleDocExportUrl("https://docs.google.com/spreadsheets/d/abc"), null);
    assert.equal(googleDocExportUrl("not a link"), null);
  });
});

describe("workspace cards", () => {
  const placed = (layout: DeskLayout) => layout.columns.map((column) => column.cards.join("+")).join(" | ");
  const everyCardOnce = (layout: DeskLayout) =>
    assert.deepEqual(
      layout.columns.flatMap((column) => column.cards).sort(),
      ["paper", "shelf", "tutor", ...layout.refs.map((ref) => `refer:${ref.id}`)].sort(),
    );
  const withTwo = () => addReference(addReference(defaultLayout(false), "a", "brainstorm"), "b", "outline");

  it("starts, and resets, with the page and one reference card and nothing else", () => {
    for (const roomy of [true, false]) {
      const start = defaultLayout(roomy);
      assert.equal(placed(start), "paper | shelf+refer:first+tutor");
      everyCardOnce(start);
      assert.equal(isCardShown(start, "paper"), true);
      assert.equal(isCardShown(start, "refer:first"), true);
      assert.equal(isCardShown(start, "tutor"), false);
      assert.equal(isCardShown(start, "companion"), false);
      // The shelf only has a card on the research and format steps, where it stays out.
      assert.equal(isCardShown(start, "shelf"), true);
      // It survives being saved and read back.
      assert.deepEqual(normalizeLayout(JSON.parse(JSON.stringify(start)), defaultLayout(!roomy)), start);
    }
    // With no page chosen, the reference shows the earliest page that is not the open one.
    const sources = referenceSources(emptyProject());
    const first = defaultLayout(true).refs[0];
    assert.equal(resolveReference(first.token, sources, "brainstorm")?.token, "research");
    assert.equal(resolveReference(first.token, sources, "outline")?.token, "brainstorm");
    // The tutor opens under the reference, and the companion under the tutor.
    const all = showCard(showCard(defaultLayout(true), "tutor", true), "companion", true);
    assert.equal(placed(all), "paper | shelf+refer:first+tutor+companion");
    assert.deepEqual(all.hidden, []);
  });

  it("moves a card within, between, and into new columns without losing or doubling one", () => {
    const start = withTwo();
    assert.equal(placed(start), "paper | shelf+refer:first+tutor+refer:a+refer:b");

    const above = moveDeskCard(start, "refer:b", { kind: "card", columnId: "col-2", before: "shelf" });
    assert.equal(placed(above), "paper | refer:b+shelf+refer:first+tutor+refer:a");

    const under = moveDeskCard(start, "tutor", { kind: "card", columnId: "col-1", before: null });
    assert.equal(placed(under), "paper+tutor | shelf+refer:first+refer:a+refer:b");

    const left = moveDeskCard(start, "refer:a", { kind: "column", before: "col-1" });
    assert.equal(placed(left), "refer:a | paper | shelf+refer:first+tutor+refer:b");
    assert.equal(new Set(left.columns.map((column) => column.id)).size, 3);

    // A column emptied by a move is removed.
    const merged = moveDeskCard(left, "refer:a", { kind: "card", columnId: "col-1", before: "paper" });
    assert.equal(placed(merged), "refer:a+paper | shelf+refer:first+tutor+refer:b");

    for (const layout of [above, under, left, merged]) everyCardOnce(layout);
    assert.equal(moveDeskCard(start, "tutor", { kind: "card", columnId: "missing", before: null }), start);
    assert.equal(moveDeskCard(start, "tutor", { kind: "card", columnId: "col-2", before: "tutor" }), start);
  });

  it("opens several reference cards, up to a limit, and removes one cleanly", () => {
    let layout = withTwo();
    assert.deepEqual(layout.refs, [
      { id: "first", token: "" },
      { id: "a", token: "brainstorm" },
      { id: "b", token: "outline" },
    ]);
    assert.equal(addReference(layout, "a", "research"), layout);
    assert.deepEqual(setReferenceToken(layout, "b", "research").refs[2], { id: "b", token: "research" });

    layout = setCardHeight(moveDeskCard(layout, "refer:a", { kind: "column", before: null }), "refer:a", 300);
    assert.equal(placed(layout), "paper | shelf+refer:first+tutor+refer:b | refer:a");
    const closed = removeReference(layout, "a");
    assert.equal(placed(closed), "paper | shelf+refer:first+tutor+refer:b");
    assert.deepEqual(closed.heights, {});
    assert.deepEqual(closed.refs, [
      { id: "first", token: "" },
      { id: "b", token: "outline" },
    ]);
    assert.equal(removeReference(closed, "a"), closed);
    everyCardOnce(closed);

    for (const id of ["c", "d", "e", "f", "g"]) layout = addReference(layout, id, "draft");
    assert.equal(layout.refs.length, 6);
    everyCardOnce(layout);
    assert.equal(referenceId(referenceCard("x_1")), "x_1");
    assert.equal(referenceId("tutor"), null);
  });

  it("never makes more than six columns", () => {
    let layout = defaultLayout(true);
    for (const id of ["a", "b", "c", "d", "e"]) {
      layout = moveDeskCard(addReference(layout, id, "draft"), `refer:${id}`, { kind: "column", before: null });
    }
    assert.equal(layout.columns.length, 6);
    assert.equal(placed(layout), "paper | shelf+refer:first+tutor | refer:a | refer:b | refer:c | refer:d+refer:e");
    // A seventh column is refused, but a card alone in its column can still move to a new place.
    assert.equal(moveDeskCard(layout, "refer:d", { kind: "column", before: "col-1" }), layout);
    assert.equal(placed(moveDeskCard(layout, "refer:a", { kind: "column", before: "col-1" })), "refer:a | paper | shelf+refer:first+tutor | refer:b | refer:c | refer:d+refer:e");
  });

  it("resizes neighboring columns while keeping a minimum width and the total", () => {
    const start = defaultLayout(false);
    const wider = resizeColumns(start, "col-1", "col-2", 620, 380, 100, 220);
    assert.equal(Math.round(wider.columns[0].weight), 72);
    assert.equal(Math.round(wider.columns[0].weight + wider.columns[1].weight), 100);
    const pinned = resizeColumns(start, "col-1", "col-2", 620, 380, 900, 220);
    assert.equal(Math.round((pinned.columns[1].weight / 100) * 1000), 220);
    assert.equal(resizeColumns(start, "col-1", "nope", 620, 380, 50, 220), start);
  });

  it("sets and clears heights, and shows and hides the tutor and shelf only", () => {
    const start = withTwo();
    assert.equal(setCardHeight(start, "tutor", 20).heights.tutor, 140);
    assert.equal(setCardHeight(start, "refer:a", 333.4).heights["refer:a"], 333);
    assert.deepEqual(setCardHeight(setCardHeight(start, "tutor", 300), "tutor", null).heights, {});
    assert.deepEqual(showCard(start, "tutor", true).hidden, []);
    assert.deepEqual(showCard(showCard(start, "tutor", true), "tutor", false).hidden, ["tutor"]);
    assert.deepEqual(showCard(start, "shelf", false).hidden, ["tutor", "shelf"]);
    assert.equal(showCard(start, "paper", false), start);
    assert.equal(showCard(start, "refer:a", false), start);
  });

  it("keeps the writing companion off the workspace until it is added", () => {
    const start = defaultLayout(false);
    assert.equal(isCardShown(start, "companion"), false);
    const added = showCard(start, "companion", true);
    assert.equal(placed(added), "paper | shelf+refer:first+tutor+companion");
    assert.equal(isCardShown(added, "companion"), true);
    assert.equal(placed(showCard(added, "companion", true)), "paper | shelf+refer:first+tutor+companion");

    // Closing keeps its place, so it comes back where the writer left it.
    const moved = moveDeskCard(added, "companion", { kind: "column", before: "col-1" });
    const closed = showCard(moved, "companion", false);
    assert.equal(isCardShown(closed, "companion"), false);
    assert.equal(placed(showCard(closed, "companion", true)), "companion | paper | shelf+refer:first+tutor");

    // A saved layout without it stays without it, and one with it keeps it.
    assert.equal(placed(normalizeLayout(JSON.parse(JSON.stringify(start)), start)), "paper | shelf+refer:first+tutor");
    const reloaded = normalizeLayout(JSON.parse(JSON.stringify(closed)), start);
    assert.equal(placed(reloaded), "companion | paper | shelf+refer:first+tutor");
    assert.deepEqual(reloaded.hidden, ["tutor", "companion"]);
  });

  it("repairs a saved layout that is damaged or out of date", () => {
    const fallback = defaultLayout(false);
    assert.equal(normalizeLayout(null, fallback), fallback);
    assert.equal(normalizeLayout({ columns: "x" }, fallback), fallback);
    assert.equal(normalizeLayout({ columns: [{ id: "a", cards: ["nonsense"] }] }, fallback), fallback);
    const fixed = normalizeLayout(
      {
        columns: [
          { id: "a", weight: -4, cards: ["tutor", "tutor", "bogus", "refer:gone"] },
          { id: "a", weight: 40, cards: ["paper", "refer:r1"] },
          { id: "b", cards: [] },
        ],
        heights: { tutor: 99999, paper: "tall", "refer:r1": 200, "refer:gone": 300 },
        hidden: ["paper", "tutor", "tutor", "refer:r1", "other"],
        refs: [{ id: "r1", token: "outline" }, { id: "r1", token: "dup" }, { id: "bad id!" }, { id: "r2", token: 7 }, "junk"],
      },
      fallback,
    );
    everyCardOnce(fixed);
    assert.equal(placed(fixed), "tutor | paper+refer:r1+shelf+refer:r2");
    assert.equal(new Set(fixed.columns.map((column) => column.id)).size, 2);
    assert.equal(fixed.columns[0].weight, 30);
    assert.deepEqual(fixed.heights, { tutor: 2400, "refer:r1": 200 });
    assert.deepEqual(fixed.hidden, ["tutor"]);
    assert.deepEqual(fixed.refs, [
      { id: "r1", token: "outline" },
      { id: "r2", token: "" },
    ]);
  });

  it("carries the single Reference card of an older layout over when it was open", () => {
    const old = { columns: [{ id: "col-1", weight: 60, cards: ["paper"] }, { id: "col-2", weight: 40, cards: ["shelf", "tutor", "refer"] }], heights: { refer: 250 } };
    const open = normalizeLayout({ ...old, hidden: [] }, defaultLayout(false));
    assert.equal(placed(open), "paper | shelf+tutor+refer:first");
    assert.deepEqual(open.refs, [{ id: "first", token: "" }]);
    assert.deepEqual(open.heights, { "refer:first": 250 });
    const closed = normalizeLayout({ ...old, hidden: ["refer"] }, defaultLayout(false));
    assert.equal(placed(closed), "paper | shelf+tutor");
    assert.deepEqual(closed.refs, []);
    assert.deepEqual(closed.heights, {});
  });

  it("chooses what a reference card shows on each step", () => {
    const sources = referenceSources({ ...emptyProject(), sections: [{ id: "s1", title: "Intro", note: "" }, { id: "s2", title: "", note: "" }] });
    assert.deepEqual(sources.map((source) => source.token), ["brainstorm", "research", "outline", "draft", "section:s1", "section:s2", "format"]);
    assert.equal(sources[4].label, "Draft · Intro");
    assert.equal(sources[5].label, "Draft · Untitled section");

    assert.equal(resolveReference("outline", sources, "draft")?.label, "Outline");
    // A card pointed at the open page is left out on that step.
    assert.equal(resolveReference("outline", sources, "outline"), null);
    // A card pointed at a page that no longer exists falls back to the first other page.
    assert.equal(resolveReference("section:gone", sources, "brainstorm")?.token, "research");
    assert.equal(resolveReference("", sources, "research")?.token, "brainstorm");

    assert.equal(nextReference(sources, "outline", [])?.token, "brainstorm");
    assert.equal(nextReference(sources, "outline", ["brainstorm", "research"])?.token, "draft");
    assert.equal(nextReference(sources, "brainstorm", sources.map((source) => source.token))?.token, "research");
  });
});

describe("mind map connections and outline order", () => {
  const idea = (id: string, x: number, y: number, parentId: string | null = null, text = id) => ({ id, text, x, y, parentId });
  const nodes = [idea("a", 0, 0), idea("b", 300, 0, "a"), idea("c", 0, 300), idea("d", 300, 300, "", "")];

  it("connects two ideas once, in either direction, and not along an existing branch", () => {
    let links = connectIdeas(nodes, [], "b", "c", "l1");
    assert.deepEqual(links, [{ id: "l1", from: "b", to: "c" }]);
    assert.equal(connectIdeas(nodes, links, "c", "b", "l2"), links);
    assert.equal(connectIdeas(nodes, links, "a", "b", "l3"), links);
    assert.equal(connectIdeas(nodes, links, "c", "c", "l4"), links);
    assert.equal(connectIdeas(nodes, links, "c", "missing", "l5"), links);
    links = connectIdeas(nodes, links, "c", "d", "l6");
    assert.equal(areConnected(nodes, links, "d", "c"), true);
    assert.deepEqual(mindConnections(nodes, links).map((item) => `${item.kind}:${item.from.id}-${item.to.id}`), [
      "branch:a-b",
      "link:b-c",
      "link:c-d",
    ]);
    assert.deepEqual(
      cleanLinks(nodes, [...links, { id: "l6", from: "a", to: "c" }, { id: "x", from: "d", to: "c" }, { id: "y", from: "a", to: "gone" }]),
      links,
    );
  });

  it("removes a connection or an idea without leaving loose ends", () => {
    const links = [
      { id: "l1", from: "b", to: "c" },
      { id: "l2", from: "c", to: "d" },
    ];
    assert.deepEqual(removeConnection(nodes, links, "link:l1").links, [links[1]]);
    const cut = removeConnection(nodes, links, "branch:b");
    assert.equal(cut.nodes.find((node) => node.id === "b")?.parentId, null);
    assert.equal(cut.links, links);

    const tree = [idea("a", 0, 0), idea("b", 300, 0, "a"), idea("e", 600, 0, "b")];
    const without = removeIdea(tree, [{ id: "l", from: "b", to: "a" }, { id: "m", from: "e", to: "a" }], "b");
    assert.deepEqual(without.nodes.map((node) => `${node.id}<${node.parentId}`), ["a<null", "e<a"]);
    // The link from e to a would now repeat the branch between them, so it goes too.
    assert.deepEqual(without.links, []);
  });

  it("lays the map out as a picture that fits the ideas with words in them", () => {
    const measure = (piece: string) => piece.length * 10;
    assert.deepEqual(wrapText("one two three four", 90, measure), ["one two", "three", "four"]);
    assert.deepEqual(wrapText("abcdefghijklmnop q", 50, measure), ["abcde", "fghij", "klmno", "p q"]);
    assert.deepEqual(wrapText("top\n\nbottom", 90, measure), ["top", "", "bottom"]);

    const picture = layoutPicture(
      [idea("a", 100, 50, null, "A first idea that needs more than one line to fit"), idea("b", 400, 250, "a", "Second"), idea("d", 900, 900, "a", "  ")],
      [{ id: "l", from: "a", to: "d" }],
      measure,
    );
    assert.ok(picture);
    assert.equal(picture.cards.length, 2);
    assert.deepEqual([picture.cards[0].x, picture.cards[0].y], [24, 24]);
    assert.equal(picture.cards[0].lines.length, 4);
    assert.equal(picture.cards[0].height, 104);
    assert.deepEqual([picture.cards[1].x, picture.cards[1].y, picture.cards[1].height], [324, 224, 56]);
    assert.deepEqual([picture.width, picture.height], [532, 304]);
    assert.deepEqual(picture.lines, [{ x1: 116, y1: 76, x2: 416, y2: 252 }]);
    assert.equal(layoutPicture([idea("d", 0, 0, null, "")], [], measure), null);

    const html = appendPicture("", "data:image/png;base64,AAAA", 'Mind map: "a" <b>', 532.4, 304);
    assert.equal(html, '<p><img src="data:image/png;base64,AAAA" alt="Mind map: &quot;a&quot; &lt;b&gt;" width="532" height="304"></p>');
  });

  it("reads a page back as its words and its own pictures, in order", () => {
    const page =
      '<p>Before &amp; after</p><p><img src="data:image/png;base64,AAAA" alt="Mind map: a; &quot;b&quot;" width="10" height="10"></p>' +
      '<p>Then <b>more</b></p><img src="https://example.com/x.png" alt="not ours"><img src="data:image/svg+xml;base64,AAAA">';
    assert.deepEqual(pagePieces(page), [
      { kind: "text", value: "Before & after", alt: "" },
      { kind: "picture", value: "data:image/png;base64,AAAA", alt: 'Mind map: a; "b"' },
      { kind: "text", value: "Then more", alt: "" },
    ]);
    assert.deepEqual(pagePieces(""), []);
    assert.deepEqual(pagePieces("Plain words"), [{ kind: "text", value: "Plain words", alt: "" }]);
  });

  it("moves an outline section to a chosen place and keeps its notes", () => {
    const sections = ["a", "b", "c", "d"].map((id) => ({ id, title: id, note: `${id} note` }));
    const order = (list: { id: string }[]) => list.map((item) => item.id).join("");
    assert.equal(order(moveSectionTo(sections, "a", 2)), "bcad");
    assert.equal(order(moveSectionTo(sections, "d", 0)), "dabc");
    assert.equal(moveSectionTo(sections, "b", 1), sections);
    assert.equal(moveSectionTo(sections, "b", 9), sections);
    assert.equal(moveSectionTo(sections, "zz", 0), sections);
    assert.equal(moveSectionTo(sections, "a", 3)[3].note, "a note");

    const saved = normalizeProject({
      sections: [{ id: "s1", title: "Intro", note: "x".repeat(900) }, { id: "s2", title: "Old section" }],
      mindNodes: [idea("a", 0, 0), idea("b", 10, 10, "a")],
      mindLinks: [{ id: "l", from: "a", to: "b" }, { id: "m", from: "b", to: "nowhere" }, "junk"],
    });
    assert.equal(saved.sections[0].note.length, 400);
    assert.equal(saved.sections[1].note, "");
    assert.deepEqual(saved.mindLinks, []);
    assert.deepEqual(normalizeProject({}).mindLinks, []);
  });
});

describe("places the tutor points at", () => {
  const page = "Many studies have looked at this topic. This shows that social media is bad for teens.\nSome schools ban phones and some don’t. It effects there grades alot.";

  it("finds a quoted phrase as the page words it, despite small copying differences", () => {
    assert.equal(locatePhrase(page, "social media is bad"), "social media is bad");
    // A straight apostrophe, a changed capital, and doubled spaces.
    assert.equal(locatePhrase(page, "some schools  ban phones and some don't"), "Some schools ban phones and some don’t");
    // Quote marks wrapped around it, and a full stop the page does not have there.
    assert.equal(locatePhrase(page, "“looked at this topic.”"), "looked at this topic");
    assert.equal(locatePhrase(page, "\"it effects there grades\"."), "It effects there grades");
    assert.equal(locatePhrase(page, "a phrase that is not on the page"), "");
    assert.equal(locatePhrase(page, "   "), "");
    // A phrase cannot run across a line break.
    assert.equal(locatePhrase(page, "bad for teens.\nSome schools"), "");
    assert.equal(locatePhrase(page, "bad for teens. Some schools"), "");
  });

  it("keeps real, separate places in page order and drops the rest", () => {
    const points = sanitizePoints(
      [
        { phrase: "it effects there grades alot", reason: "Three word-level slips in a row." },
        { phrase: "This shows that social media is bad for teens.", reason: "The conclusion outruns the evidence." },
        { phrase: "social media is bad", reason: "Overlaps the place above." },
        { phrase: "not in the page at all", reason: "Invented." },
        { phrase: "Many studies", reason: "   " },
        { phrase: 7, reason: "Not text." },
        "junk",
      ],
      page,
    );
    assert.deepEqual(points, [
      { phrase: "This shows that social media is bad for teens.", reason: "The conclusion outruns the evidence." },
      { phrase: "It effects there grades alot", reason: "Three word-level slips in a row." },
    ]);
    assert.deepEqual(sanitizePoints("nope", page), []);
    assert.deepEqual(sanitizePoints([{ phrase: "Many studies", reason: "Vague." }], ""), []);
    const many = sanitizePoints(page.split(/\s+/).slice(0, 10).map((word) => ({ phrase: word, reason: "x" })), page);
    assert.equal(many.length <= 5, true);
  });

  it("carries the places through a reply, and falls back to the first place for the quoted phrase", () => {
    const reply = sanitizeFeedback(
      {
        label: "Logic",
        quotedPhrase: "words the model made up",
        feedback: "The conclusion does not follow.",
        why: "A reader stops trusting the evidence.",
        nextAction: "Reconcile the two studies.",
        points: [{ phrase: "this shows that social media is bad for teens", reason: "It ignores the second study." }],
      },
      page,
    );
    assert.equal(reply?.quotedPhrase, "This shows that social media is bad for teens");
    assert.deepEqual(reply?.points, [{ phrase: "This shows that social media is bad for teens", reason: "It ignores the second study." }]);
    assert.deepEqual(sanitizeFeedback({ feedback: "Fine." }, page)?.points, []);
  });

  it("tells the model the writer’s two answers, the function rules, and how to give places", () => {
    const messages = tutorMessages({
      ...baseContext,
      step: "revise",
      draft: page,
      writingFor: "An op-ed for the school paper.",
      helpOn: "Persuading the school board.",
      allowed: { surface: true, structural: false, idea: false, reasoning: false },
    });
    assert.match(messages.user, /What this writing is for: An op-ed for the school paper\./);
    assert.match(messages.user, /What the writer wants help on: Persuading the school board\./);
    assert.match(messages.system, /Reasoning suggestions are not allowed/);
    assert.match(messages.system, /Surface suggestions are allowed/);
    assert.match(messages.system, /points is a list of up to four suggestions/);
    assert.match(messages.system, /they decide on each one separately/);
    assert.match(messages.system, /Give a revise or an add only when its function is allowed/);
    assert.match(messages.system, /at most two sentences and 50 words/);
    assert.equal(/Do not produce a revised version of their paragraph|The current pass is/.test(messages.system), false);
    assert.deepEqual(TUTOR_SCHEMA.required.includes("points"), true);
    assert.deepEqual(TUTOR_SCHEMA.properties.points.items.required, ["phrase", "reason", "kind", "suggestion", "function"]);
  });

  it("keeps proposed words only for a function that is allowed", () => {
    const all = { surface: true, structural: true, idea: true, reasoning: true };
    const surfaceOnly = { surface: true, structural: false, idea: false, reasoning: false };
    const raw = [
      { phrase: "It effects there grades alot", reason: "Three slips.", kind: "revise", suggestion: " It affects their grades a lot ", function: "surface" },
      { phrase: "This shows that social media is bad for teens.", reason: "No link to the evidence.", kind: "add", suggestion: "That matters because sleep loss follows late scrolling.", function: "reasoning" },
      { phrase: "", reason: "A counterexample would help.", kind: "add", suggestion: "Some teens use it to study.", function: "idea" },
      { phrase: "Many studies", reason: "Which ones?", kind: "point", suggestion: "ignored for a point", function: "idea" },
    ];
    assert.deepEqual(sanitizePoints(raw, page, all), [
      { phrase: "Many studies", reason: "Which ones?", function: "idea" },
      { phrase: "This shows that social media is bad for teens.", reason: "No link to the evidence.", kind: "add", suggestion: "That matters because sleep loss follows late scrolling.", function: "reasoning" },
      { phrase: "It effects there grades alot", reason: "Three slips.", kind: "revise", suggestion: "It affects their grades a lot", function: "surface" },
    ]);
    // An addition with no place is dropped, because the page has words it could have been placed after.
    // With only Surface suggestions allowed, the other proposals lose their words as well.
    assert.deepEqual(sanitizePoints(raw, page, surfaceOnly), [
      { phrase: "Many studies", reason: "Which ones?", function: "idea" },
      { phrase: "This shows that social media is bad for teens.", reason: "No link to the evidence.", function: "reasoning" },
      { phrase: "It effects there grades alot", reason: "Three slips.", kind: "revise", suggestion: "It affects their grades a lot", function: "surface" },
    ]);
    // With no allowance given, nothing is proposed.
    assert.equal(sanitizePoints(raw, page).some((point) => point.suggestion), false);
    // A suggestion that names no function is kept only when nothing is restricted.
    const unnamed = [{ phrase: "Many studies", reason: "Vague.", kind: "revise", suggestion: "Three recent studies" }];
    assert.equal(sanitizePoints(unnamed, page, all)[0].suggestion, "Three recent studies");
    assert.equal(sanitizePoints(unnamed, page, surfaceOnly)[0].suggestion, undefined);
    assert.equal(mayPropose(surfaceOnly, "surface"), true);
    assert.equal(mayPropose(surfaceOnly, "idea"), false);
    // New wording needs a place, and has to differ from what is there.
    assert.deepEqual(sanitizePoints([{ phrase: "nowhere on the page", reason: "x", kind: "revise", suggestion: "y", function: "surface" }], page, all), []);
    assert.equal(sanitizePoints([{ phrase: "Many studies", reason: "x", kind: "revise", suggestion: "Many studies", function: "surface" }], page, all)[0].suggestion, undefined);
    // On an empty page an addition can still be offered.
    assert.deepEqual(sanitizePoints([{ phrase: "", reason: "A place to start.", kind: "add", suggestion: "Start with the bus schedule.", function: "idea" }], "", all), [
      { phrase: "", reason: "A place to start.", kind: "add", suggestion: "Start with the bus schedule.", function: "idea" },
    ]);
    const reply = sanitizeFeedback({ feedback: "Two things.", quotedPhrase: "", points: raw }, page, surfaceOnly);
    assert.equal(reply?.points?.filter((point) => point.suggestion).length, 1);
    assert.equal(reply?.quotedPhrase, "Many studies");
  });

  it("drops proposed words that go past what the tutor may write, and keeps the place and reason", () => {
    const all = { surface: true, structural: true, idea: true, reasoning: true };
    const surfaceOnly = { surface: true, structural: false, idea: false, reasoning: false };
    const essay = "Start times\nOur bell rings at 7:30 a.m. and alot of students are tired. This proves that grades rise in every school. Buses are just an excuse, people say.";
    const words = (raw: Record<string, string>, allowed = all, guard = {}) => sanitizePoints([{ reason: "r", ...raw }], essay, allowed, guard)[0];

    // One sentence at a time. An abbreviation inside a sentence does not end it.
    const two = { phrase: "alot of students are tired. This proves that grades rise in every school.", kind: "revise", suggestion: "Students are tired, and grades may rise.", function: "structural" };
    assert.deepEqual(words(two), { phrase: two.phrase, reason: "r", function: "structural" });
    assert.equal(words({ phrase: "Our bell rings at 7:30 a.m. and alot of students are tired.", kind: "revise", suggestion: "Our bell rings at 7:30 a.m., and a lot of students are tired.", function: "surface" }).suggestion, "Our bell rings at 7:30 a.m., and a lot of students are tired.");
    // An addition may follow a place that is longer than a sentence.
    assert.equal(words({ ...two, kind: "add", suggestion: "That is my point." }).suggestion, "That is my point.");

    // No words for a section heading, except where the headings are the page.
    const title = { phrase: "Start times", kind: "revise", suggestion: "Why start times matter", function: "structural" };
    assert.equal(words(title, all, { headings: ["Start times", "Buses"] }).suggestion, undefined);
    assert.equal(words(title, all, { headings: [] }).suggestion, "Why start times matter");

    // A figure has to come from the page or from what the writer gave.
    const figure = { phrase: "This proves that grades rise in every school.", kind: "revise", suggestion: "In two schools, grades rose 4.5%.", function: "reasoning" };
    assert.equal(words(figure, all, { known: "" }).suggestion, undefined);
    assert.equal(words(figure, all, { known: "Notes: grades went up 4.5% in the classes studied." }).suggestion, "In two schools, grades rose 4.5%.");
    assert.equal(words({ ...figure, suggestion: "Grades may rise when the bell moves from 7:30." }, all, { known: "" }).suggestion, "Grades may rise when the bell moves from 7:30.");
    assert.equal(words(figure).suggestion, "In two schools, grades rose 4.5%.");

    // Nothing about what unnamed others have done, unless the writer's materials say it.
    const others = { phrase: "Buses are just an excuse, people say.", kind: "revise", suggestion: "Buses are a real problem, but other districts have successfully solved it.", function: "reasoning" };
    assert.equal(words(others, all, { known: "" }).suggestion, undefined);
    assert.equal(words(others, all, { known: "My notes: other districts have successfully solved it by sharing routes." }).suggestion, others.suggestion);
    assert.equal(words({ ...others, suggestion: "Buses are a real problem that the board has to solve." }, all, { known: "" }).suggestion, "Buses are a real problem that the board has to solve.");

    // The year in a citation is the source's. New wording may not change it, drop it, or mark it undated.
    const cited = "Sleep adds $83 billion (Hafner et al., 2017). Teens need rest (AAP, 2014).";
    const cite = (phrase: string, suggestion: string) => sanitizePoints([{ phrase, reason: "r", kind: "revise", suggestion, function: "surface" }], cited, all)[0].suggestion;
    assert.equal(cite("(Hafner et al., 2017)", "(Hafner et al., n.d.)"), undefined);
    assert.equal(cite("(Hafner et al., 2017)", "(Hafner et al., 2016)"), undefined);
    assert.equal(cite("(AAP, 2014)", "(American Academy of Pediatrics [AAP], 2014)"), "(American Academy of Pediatrics [AAP], 2014)");
    assert.equal(cite("Sleep adds $83 billion (Hafner et al., 2017).", "Sleep could add $83 billion (Hafner et al., 2017)."), "Sleep could add $83 billion (Hafner et al., 2017).");

    // A "surface" fix that rewords most of the place is kept only when every function is allowed.
    const reword = { phrase: "Buses are just an excuse, people say.", kind: "revise", suggestion: "Transportation logistics deserve careful attention from the board.", function: "surface" };
    assert.equal(words(reword, surfaceOnly).suggestion, undefined);
    assert.equal(words(reword, all).suggestion, reword.suggestion);
    assert.equal(words({ ...reword, suggestion: "Buses are just an excuse, some people say." }, surfaceOnly).suggestion, "Buses are just an excuse, some people say.");
    assert.equal(words({ phrase: "alot of students", kind: "revise", suggestion: "many students", function: "surface" }, surfaceOnly).suggestion, "many students");

    // A limit on length, for a writer who asked not to have it written for them.
    assert.equal(words({ phrase: "people say.", kind: "add", suggestion: "One way the board could answer this is by looking at how the routes are shared now.", function: "idea" }, all, { maxWords: 12 }).suggestion, undefined);
    assert.equal(words({ phrase: "people say.", kind: "add", suggestion: "One way the board could answer this is …", function: "idea" }, all, { maxWords: 12 }).suggestion, "One way the board could answer this is …");

    // The plan the model writes first is not part of the reply.
    const reply = sanitizeFeedback({ plan: "They asked for grammar help.", feedback: "One slip.", points: [] }, essay, all);
    assert.equal("plan" in (reply ?? {}), false);
  });

  it("puts the writer’s two answers first and last, and asks for a plan before the reply", () => {
    const base = { ...baseContext, step: "revise" as const, draft: page, writingFor: "A speech to the school board.", helpOn: "Cutting it to three minutes." };
    const messages = tutorMessages(base);
    assert.match(messages.user, /^What this writing is for: A speech to the school board\.\n\nWhat the writer wants help on: Cutting it to three minutes\./);
    const asked = tutorMessages({ ...base, studentRequest: "Look at my grammar." });
    // The request comes first and the answers shape it.
    assert.match(asked.user, /Before you answer:\nThe request for this reply: “Look at my grammar\.” The suggestions answer it\.\nOverall, the writer wants help on: “Cutting it to three minutes\.” Among what the request covers[^\n]*\nUse only facts that are in the materials above\.[^\n]*$/);
    assert.match(tutorMessages({ ...base, studentRequest: "", helpOn: "" }).user, /Before you answer:\nThe writer did not say what they want help on overall, so follow their request\./);
    assert.match(messages.system, /it comes first: the suggestions answer the request/);
    assert.match(messages.system, /plan comes first and is not shown to the writer/);
    assert.match(messages.system, /Never work against what they asked for/);
    assert.match(messages.system, /never says what other people, schools, places, or studies did or found/);
    assert.match(messages.system, /Never change the author, year, or page in a citation/);
    assert.deepEqual(TUTOR_SCHEMA.propertyOrdering[0], "plan");
    assert.equal(TUTOR_SCHEMA.required.includes("plan"), true);
    assert.match(knownMaterials({ ...base, sourceNotes: "Crashes fell 70%.", sources: [{ title: "T", authors: "A", year: "2014", abstract: "", notes: "n", kind: "journal" }] }), /Crashes fell 70%\.[\s\S]*2014/);
  });
});

describe("sample essay project", () => {
  it("is a complete project that loads unchanged and has the problems it promises", () => {
    const sample = sampleEssayProject();
    const loaded = normalizeProject(sample);
    assert.deepEqual({ ...loaded, updatedAt: "" }, { ...sample, updatedAt: "" });
    assert.notEqual(sampleEssayProject().id, sample.id);
    assert.equal(Boolean(sample.writingFor && sample.helpOn && sample.brainstormDoc && sample.researchNotes), true);
    for (const section of sample.sections) assert.ok(sample.drafts[section.id].length > 100, section.title);
    assert.deepEqual(Object.keys(sample.drafts).sort(), sample.sections.map((section) => section.id).sort());
    assert.equal(sample.mindNodes.length, 5);
    // Rough draft and Revise and edit are set to repeat.
    assert.deepEqual(repeatMarks(workflowCards(sample.workflow), sample.workflowRepeats), [0, 0, 0, 1, 1, 0]);

    const found = findCitations(Object.values(sample.drafts).join("\n"));
    const unmatched = found.filter((item) => !matchingSource(item, sample.sources, [])).map((item) => item.name);
    assert.deepEqual(unmatched.sort(), ["AAP", "Delgado"]);
    assert.equal(found.filter((item) => matchingSource(item, sample.sources, [])).length, 3);
    const rand = sample.sources.find((item) => item.id === "src_hafner") as SourceRecord;
    assert.ok(missingFields(rand, "APA").map((gap) => gap.field).includes("year"));
  });
});

describe("writing companion", () => {
  it("counts words added to one project toward a words goal, and pays out once", () => {
    let state = setGoal(noteWords(defaultCompanion(), "p1", 400), "words", 100);
    assert.deepEqual(state.goal, { kind: "words", target: 100, progress: 0, stars: 1, running: false, done: false });
    state = noteWords(state, "p1", 460);
    assert.equal(state.goal?.progress, 60);
    // Deleting takes nothing back, and writing again counts again.
    state = noteWords(state, "p1", 430);
    assert.equal(state.goal?.progress, 60);
    // Opening another project only moves the starting point.
    state = noteWords(state, "p2", 5000);
    assert.equal(state.goal?.progress, 60);
    state = noteWords(state, "p2", 5030);
    assert.equal(state.goal?.progress, 90);
    assert.deepEqual(goalProgress(state.goal!), { fraction: 0.9, left: 10, done: 90 });
    assert.equal(noteWords(state, "p2", 5030), state);

    state = noteWords(state, "p2", 5300);
    assert.equal(state.goal?.done, true);
    assert.equal(state.goal?.progress, 100);
    assert.equal(state.stars, 1);
    assert.equal(state.goalsMet, 1);
    assert.deepEqual(state.cheer, { text: "Goal met: 100 words written.", stars: 1 });
    // More words after the goal is met earn nothing more.
    assert.equal(noteWords(state, "p2", 6000).stars, 1);
    assert.equal(dismissCheer(state).cheer, null);
    assert.equal(clearGoal(state).goal, null);
  });

  it("runs a minutes goal only while its timer is running", () => {
    let state = setGoal(defaultCompanion(), "minutes", 20);
    assert.equal(state.goal?.running, true);
    assert.equal(state.goal?.stars, 2);
    state = noteTime(state, 5 * 60_000);
    assert.deepEqual(goalProgress(state.goal!), { fraction: 0.25, left: 15, done: 5 });
    state = setTimerRunning(state, false);
    assert.equal(noteTime(state, 60_000), state);
    state = noteTime(setTimerRunning(state, true), 16 * 60_000);
    assert.equal(state.goal?.done, true);
    assert.equal(state.goal?.running, false);
    assert.equal(state.stars, 2);
    assert.equal(state.cheer?.text, "Goal met: 20 minutes of writing.");
    // A words goal ignores the clock, and a minutes goal ignores words.
    assert.equal(noteTime(setGoal(state, "words", 100), 60_000).goal?.progress, 0);
    assert.equal(noteWords(noteWords(setGoal(state, "minutes", 10), "p", 0), "p", 500).goal?.progress, 0);
  });

  it("sizes goals and their stars", () => {
    assert.deepEqual([50, 249, 250, 499, 500].map((size) => goalStars("words", size)), [1, 1, 2, 2, 3]);
    assert.deepEqual([5, 19, 20, 39, 40].map((size) => goalStars("minutes", size)), [1, 1, 2, 2, 3]);
    assert.equal(setGoal(defaultCompanion(), "words", 3).goal?.target, 50);
    assert.equal(setGoal(defaultCompanion(), "words", 999_999).goal?.target, 5000);
    assert.equal(setGoal(defaultCompanion(), "minutes", 1).goal?.target, 5);
    assert.equal(setGoal(defaultCompanion(), "minutes", NaN).goal?.target, 25);
  });

  it("pays for a finished section once, however often it is ticked", () => {
    let state = setSectionFinished(defaultCompanion(), "p1", "s1", "Introduction", true);
    assert.equal(isFinished(state, "p1", "s1"), true);
    assert.equal(state.stars, SECTION_STARS);
    assert.deepEqual(state.cheer, { text: "Section finished: Introduction.", stars: SECTION_STARS });
    assert.equal(setSectionFinished(state, "p1", "s1", "Introduction", true), state);

    state = setSectionFinished(state, "p1", "s1", "Introduction", false);
    assert.equal(isFinished(state, "p1", "s1"), false);
    assert.deepEqual(state.finished, {});
    assert.equal(state.stars, SECTION_STARS);
    state = setSectionFinished(state, "p1", "s1", "Introduction", true);
    assert.equal(state.stars, SECTION_STARS);

    // The same section id in another project is a different section.
    state = setSectionFinished(state, "p2", "s1", "", true);
    assert.equal(state.stars, SECTION_STARS * 2);
    assert.equal(state.cheer?.text, "Section finished: Untitled section.");
  });

  it("unlocks styles with stars, and only wears what is owned", () => {
    const start = defaultCompanion();
    assert.equal(unlockItem(start, "fox", "character"), start);
    assert.equal(wearItem(start, "fox", "character"), start);
    assert.equal(previewLook(start.look, "fox", "character").character, "fox");
    assert.deepEqual(previewLook(start.look, "lamp", "extra").extras, ["mug", "lamp"]);

    let state = unlockItem({ ...start, stars: 5 }, "fox", "character");
    assert.equal(state.stars, 2);
    assert.equal(state.look.character, "fox");
    assert.equal(unlockItem(state, "fox", "character"), state);
    assert.equal(unlockItem(state, "rain", "scene"), state);
    assert.equal(unlockItem(state, "fox", "scene"), state);

    state = wearItem(state, "bear", "character");
    assert.equal(state.look.character, "bear");
    assert.equal(wearItem(state, "bear", "character"), state);
    // Desk extras go out and away one at a time.
    state = unlockItem(state, "lamp", "extra");
    assert.deepEqual(state.look.extras, ["mug", "lamp"]);
    assert.deepEqual(wearItem(state, "mug", "extra").look.extras, ["lamp"]);
    assert.equal(state.stars, 0);

    // Every group has something free, and ids are not shared between groups.
    for (const group of ["character", "sweater", "tool", "hat", "extra", "scene"]) {
      assert.ok(COMPANION_ITEMS.some((item) => item.group === group && item.cost === 0), group);
    }
    assert.equal(new Set(COMPANION_ITEMS.map((item) => item.id)).size, COMPANION_ITEMS.length);
  });

  it("repairs saved state, and never brings back a running timer or a locked style", () => {
    assert.deepEqual(normalizeCompanion(null), defaultCompanion());
    assert.deepEqual(normalizeCompanion("junk"), defaultCompanion());
    const saved = setSectionFinished(unlockItem({ ...setGoal(defaultCompanion(), "minutes", 25), stars: 4 }, "fox", "character"), "p", "s", "A", true);
    const loaded = normalizeCompanion(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(
      { ...loaded, owned: [...loaded.owned].sort() },
      { ...saved, owned: [...saved.owned].sort(), goal: { ...saved.goal!, running: false } },
    );

    const fixed = normalizeCompanion({
      name: "   ",
      stars: -5,
      owned: ["fox", "nonsense", 7],
      look: { character: "cat", sweater: "ink", tool: "fox", hat: "none", scene: "plain", extras: ["mug", "mug", "lamp", 3] },
      goal: { kind: "words", target: 1, progress: 99999 },
      finished: { p: ["a", "a", 4], q: "no" },
      rewarded: ["p:a", "p:a", null],
      cheer: { text: 5 },
    });
    assert.equal(fixed.name, "Pip");
    assert.equal(fixed.stars, 0);
    assert.equal(fixed.owned.includes("fox"), true);
    assert.equal(fixed.owned.includes("nonsense"), false);
    // The cat and the ink sweater were never unlocked, and a fox is not a writing tool.
    assert.deepEqual(fixed.look, { character: "bear", sweater: "sage", tool: "notebook", hat: "none", scene: "plain", extras: ["mug"] });
    assert.deepEqual(fixed.goal, { kind: "words", target: 50, progress: 50, stars: 1, running: false, done: false });
    assert.deepEqual(fixed.finished, { p: ["a"] });
    assert.deepEqual(fixed.rewarded, ["p:a"]);
    assert.equal(fixed.cheer, null);
  });
});


describe("edit history", () => {
  const T0 = "2026-03-01T12:00:00.000Z";
  const later = (ms: number) => new Date(new Date(T0).getTime() + ms).toISOString();
  const draft = (intro: string, body: string) => ({
    ...emptyProject(),
    sections: [
      { id: "a", title: "Intro", note: "" },
      { id: "b", title: "Body", note: "" },
    ],
    drafts: { a: intro, b: body },
    revisionPriority: "Tighten the claim.",
  });

  it("marks what was added and removed, word by word and in reading order", () => {
    assert.deepEqual(diffWords("The quick brown fox jumps.\n\nSecond stays.", "The quick red fox leaps high.\n\nSecond stays."), [
      { kind: "same", text: "The quick " },
      { kind: "removed", text: "brown" },
      { kind: "added", text: "red" },
      { kind: "same", text: " fox " },
      { kind: "removed", text: "jumps" },
      { kind: "added", text: "leaps high" },
      { kind: "same", text: ".\n\nSecond stays." },
    ]);
    // A reworded phrase reads as one removal and one addition, and punctuation stays put.
    assert.deepEqual(diffWords("See the brown fox, there.", "See the red cat, there."), [
      { kind: "same", text: "See the " },
      { kind: "removed", text: "brown fox" },
      { kind: "added", text: "red cat" },
      { kind: "same", text: ", there." },
    ]);
    assert.deepEqual(diffWords("It is important.", "It is important. Really."), [
      { kind: "same", text: "It is important." },
      { kind: "added", text: " Really." },
    ]);
    assert.deepEqual(diffWords("", "new text"), [{ kind: "added", text: "new text" }]);
    assert.deepEqual(diffWords("old", ""), [{ kind: "removed", text: "old" }]);
    assert.deepEqual(diffWords("same", "same"), [{ kind: "same", text: "same" }]);
    assert.deepEqual(diffWords("", ""), []);
    // Putting the parts back together gives each side exactly.
    const before = "One two three four five six.";
    const after = "Zero one two four FIVE six seven.";
    const parts = diffWords(before, after);
    assert.equal(parts.filter((part) => part.kind !== "added").map((part) => part.text).join(""), before);
    assert.equal(parts.filter((part) => part.kind !== "removed").map((part) => part.text).join(""), after);
  });

  it("saves a version with the revision priority as its note, and only when the draft changed", () => {
    const start = draft("<p>First try.</p>", "Body text.");
    assert.equal(hasUnsavedChanges(start), true);
    const saved = saveVersion(start, "saved", T0, "v1");
    assert.equal(saved.revisions.length, 1);
    assert.deepEqual(saved.revisions[0], {
      id: "v1",
      savedAt: T0,
      kind: "saved",
      note: "Tighten the claim.",
      sections: [
        { id: "a", title: "Intro", text: "<p>First try.</p>" },
        { id: "b", title: "Body", text: "Body text." },
      ],
    });
    assert.equal(hasUnsavedChanges(saved), false);
    assert.equal(saveVersion(saved, "saved", later(1000), "v2"), saved);

    const noted = setVersionNote(saved, "v1", "Cut the hedging.");
    assert.equal(noted.revisions[0].note, "Cut the hedging.");
    assert.equal(noted.revisionPriority, "Tighten the claim.");
    assert.equal(hasUnsavedChanges(noted), false);
  });

  it("keeps a version automatically before the first edit, then only after the gap", () => {
    const start = draft("First try.", "Body text.");
    const first = autoVersion(start, T0, "v1");
    assert.equal(first.revisions.length, 1);
    assert.equal(first.revisions[0].kind, "auto");
    assert.equal(first.revisions[0].note, "");

    const edited = { ...first, drafts: { ...first.drafts, a: "Second try." } };
    assert.equal(autoVersion(edited, later(AUTO_GAP_MS - 1), "v2"), edited);
    const second = autoVersion(edited, later(AUTO_GAP_MS), "v2");
    assert.deepEqual(second.revisions.map((item) => item.id), ["v2", "v1"]);
    assert.equal(second.revisions[0].sections[0].text, "Second try.");

    // Nothing written yet means nothing worth keeping.
    const blank = draft("", "<p><br></p>");
    assert.equal(autoVersion(blank, T0, "v1"), blank);
  });

  it("restores a version, keeping the draft as it was so the restore can be undone", () => {
    let project = saveVersion(draft("<p><strong>First</strong> try.</p>", "Body one."), "saved", T0, "v1");
    project = { ...project, drafts: { a: "Second try.", b: "Body two." } };
    project = saveVersion(project, "saved", later(1000), "v2");
    project = { ...project, drafts: { a: "Third try.", b: "Body two." } };

    const restored = restoreVersion(project, "v1", later(2000), "v3");
    assert.deepEqual(restored.drafts, { a: "<p><strong>First</strong> try.</p>", b: "Body one." });
    assert.deepEqual(restored.revisions.map((item) => [item.id, item.kind]), [["v3", "restore"], ["v2", "saved"], ["v1", "saved"]]);
    assert.equal(restored.revisions[0].sections[0].text, "Third try.");
    // And back again.
    assert.deepEqual(restoreVersion(restored, "v3", later(3000), "v4").drafts, { a: "Third try.", b: "Body two." });
    assert.equal(restoreVersion(project, "nope", later(2000), "v3"), project);

    // A section taken off the outline since is left out, and one added since keeps its text.
    const reshaped = {
      ...project,
      sections: [
        { id: "a", title: "Intro", note: "" },
        { id: "c", title: "New part", note: "" },
      ],
      drafts: { a: "Third try.", c: "Fresh." },
    };
    assert.deepEqual(restorePlan(reshaped, reshaped.revisions[1]), { restored: 1, missing: ["Body"] });
    const partial = restoreVersion(reshaped, "v1", later(2000), "v3");
    assert.deepEqual(partial.drafts, { a: "<p><strong>First</strong> try.</p>", c: "Fresh." });
  });

  it("deletes a version from the history without touching the draft", () => {
    let project = saveVersion(draft("First try.", "Body one."), "saved", T0, "v1");
    project = { ...project, drafts: { a: "Second try.", b: "Body one." } };
    project = saveVersion(project, "saved", later(1000), "v2");
    project = { ...project, drafts: { a: "Third try.", b: "Body one." } };
    project = saveVersion(project, "saved", later(2000), "v3");

    const fewer = removeVersion(project, "v2");
    assert.deepEqual(fewer.revisions.map((item) => item.id), ["v3", "v1"]);
    assert.deepEqual(fewer.drafts, project.drafts);
    // The version after the deleted one is now compared with the one before it.
    assert.deepEqual(versionChanges(fewer.revisions[1].sections, fewer.revisions[0].sections)[0].parts, [
      { kind: "removed", text: "First" },
      { kind: "added", text: "Third" },
      { kind: "same", text: " try." },
    ]);
    assert.equal(removeVersion(project, "nope"), project);

    // Deleting the newest leaves the draft unsaved again, and deleting them all empties the history.
    const noNewest = removeVersion(project, "v3");
    assert.equal(hasUnsavedChanges(project), false);
    assert.equal(hasUnsavedChanges(noNewest), true);
    assert.deepEqual(removeVersion(removeVersion(noNewest, "v2"), "v1").revisions, []);
  });

  it("describes what each version changed, section by section", () => {
    const older = [
      { id: "a", title: "Intro", text: "<p>The press changed everything.</p>" },
      { id: "b", title: "Body", text: "Stays the same." },
      { id: "gone", title: "Old part", text: "Cut this part." },
    ];
    const newer = [
      { id: "a", title: "Intro", text: "<p>The press changed <em>reading</em> slowly.</p>" },
      { id: "b", title: "Body", text: "<p>Stays the same.</p>" },
      { id: "c", title: "", text: "Two words" },
    ];
    const changes = versionChanges(older, newer);
    assert.deepEqual(changes.map((change) => [change.id, change.title, change.status, change.added, change.removed]), [
      ["a", "Intro", "changed", 2, 1],
      ["b", "Body", "same", 0, 0],
      ["c", "Untitled section", "new", 2, 0],
      ["gone", "Old part", "gone", 0, 3],
    ]);
    assert.deepEqual(changes[0].parts, [
      { kind: "same", text: "The press changed " },
      { kind: "removed", text: "everything" },
      { kind: "added", text: "reading slowly" },
      { kind: "same", text: "." },
    ]);
    assert.equal(changeSummary(changes), "4 words added, 4 removed");
    assert.equal(changeSummary(versionChanges(newer, newer)), "No change in wording");
    assert.equal(changeSummary(versionChanges([{ id: "a", title: "Intro", text: "One" }], [{ id: "a", title: "Intro", text: "One more" }])), "1 word added");
    const first = versionChanges(null, newer);
    assert.equal(first.every((change) => change.status === "first"), true);
    assert.equal(changeSummary(first), "Earliest version kept");
  });

  it("bounds the history, dropping automatic versions before saved ones", () => {
    let project = draft("Start.", "Body.");
    for (let index = 0; index < REVISION_LIMIT + 10; index += 1) {
      project = { ...project, drafts: { ...project.drafts, a: `Try ${index}.` } };
      project = saveVersion(project, index < 5 ? "saved" : "auto", later(index * 1000), `v${index}`);
    }
    assert.equal(project.revisions.length, REVISION_LIMIT);
    assert.equal(project.revisions[0].id, `v${REVISION_LIMIT + 9}`);
    for (let index = 0; index < 5; index += 1) assert.ok(project.revisions.some((item) => item.id === `v${index}`), `v${index}`);

    // Very large drafts are held to a size budget, and the newest version always stays.
    let heavy = draft("x", "y");
    for (let index = 0; index < 4; index += 1) {
      heavy = { ...heavy, drafts: { ...heavy.drafts, a: `${index}`.repeat(REVISION_BUDGET / 2 - 10) } };
      heavy = saveVersion(heavy, "saved", later(index * 1000), `h${index}`);
    }
    assert.deepEqual(heavy.revisions.map((item) => item.id), ["h3", "h2"]);
  });

  it("reads saved versions back, newest first, and drops what is malformed", () => {
    const project = saveVersion(draft("One.", "Two."), "saved", T0, "v1");
    assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(project))).revisions, project.revisions);
    assert.deepEqual(normalizeProject({}).revisions, []);
    assert.deepEqual(emptyProject().revisions, []);
    assert.deepEqual(sampleProject().revisions, []);
    assert.deepEqual(sampleEssayProject().revisions, []);

    const cleaned = normalizeRevisions([
      null,
      { id: "", savedAt: T0, sections: [] },
      { id: "bad-date", savedAt: "soon", sections: [] },
      { id: "old", savedAt: T0, kind: "mystery", note: 7, sections: [{ id: "a", text: "A" }, { id: "", text: "x" }, { id: "b" }, "junk"] },
      { id: "new", savedAt: later(5000), kind: "restore", note: "Why", sections: [{ id: "a", title: "Intro", text: "B" }] },
      { id: "new", savedAt: later(9000), sections: [] },
    ]);
    assert.deepEqual(cleaned, [
      { id: "new", savedAt: later(5000), kind: "restore", note: "Why", sections: [{ id: "a", title: "Intro", text: "B" }] },
      { id: "old", savedAt: T0, kind: "saved", note: "", sections: [{ id: "a", title: "", text: "A" }] },
    ]);
    assert.deepEqual(normalizeRevisions("junk"), []);
  });
});

describe("tutor suggestions", () => {
  const entry: LogEntry = {
    ...blankEntry("log_s"),
    source: "gemini",
    step: "revise",
    studentRequest: "Is this clear?",
    includeNote: true,
    response: "Two places need work.",
    points: [
      { phrase: "it effects there grades", reason: "Word-level slips.", kind: "revise", suggestion: "it affects their grades", function: "surface" },
      { phrase: "social media is bad", reason: "Too broad for the evidence." },
      { phrase: "", reason: "A counterexample would help.", kind: "add", suggestion: "Some teens use it to study.", function: "idea" },
    ],
  };

  it("records a decision for each suggestion, and clears it when chosen again", () => {
    const one = decidePoint(entry, 0, "used", "page now");
    assert.deepEqual(one.points?.map((point) => point.disposition), ["used", undefined, undefined]);
    assert.equal(one.afterText, "page now");
    assert.equal(one.disposition, null);
    const two = decidePoint(decidePoint(one, 1, "unused", "page now"), 2, "adapted", "page later");
    assert.deepEqual(two.points?.map((point) => point.disposition), ["used", "unused", "adapted"]);
    assert.deepEqual(decidePoint(two, 0, "used", "x").points?.map((point) => point.disposition), [undefined, "unused", "adapted"]);
    assert.equal("disposition" in (decidePoint(two, 0, "used", "x").points?.[0] ?? {}), false);
    assert.equal(decidePoint(entry, 9, "used", "x"), entry);

    assert.equal(decisionSummary(entry), "");
    assert.equal(decisionSummary(one), "1 used · 2 not decided");
    assert.equal(decisionSummary(two), "1 used · 1 adapted · 1 not used");
    // A reply with no separate suggestions is still decided on as a whole.
    assert.equal(decisionSummary({ ...blankEntry("x"), disposition: "adapted" }), "Adapted");
    assert.equal(decisionSummary(blankEntry("x")), "");
  });

  it("keeps a note only for a suggestion that was adapted", () => {
    const adapted = notePoint(decidePoint(entry, 2, "adapted", "p"), 2, "Used my own example.", "p");
    assert.equal(adapted.points?.[2].note, "Used my own example.");
    assert.equal(pointNote(adapted.points![2]), "Used my own example.");
    // Switching to Use keeps what was typed but stops counting it.
    const switched = decidePoint(adapted, 2, "used", "p");
    assert.equal(pointNote(switched.points![2]), "");
    assert.equal("note" in (notePoint(adapted, 2, "", "p").points?.[2] ?? {}), false);
    assert.equal(notePoint(entry, 9, "x", "p"), entry);

    assert.equal(proposalLabel(entry.points![0]), "Suggested revision");
    assert.equal(proposalLabel(entry.points![1]), "");
    assert.equal(proposalLabel(entry.points![2]), "Suggested addition");
    assert.equal(proposalLabel({ phrase: "here", reason: "r", kind: "add", suggestion: "More." }), "Suggested addition, after this place");
  });

  it("saves suggestions and decisions with the project, and drops what is malformed", () => {
    const decided = notePoint(decidePoint(decidePoint(entry, 0, "used", "p"), 2, "adapted", "p"), 2, "My own example.", "p");
    const project = { ...emptyProject(), log: [decided] };
    assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(project))).log[0].points, decided.points);
    // An entry saved before suggestions existed loads as it was.
    assert.deepEqual(cleanPoint({ phrase: "old place", reason: "old reason" }), { phrase: "old place", reason: "old reason" });
    assert.deepEqual(cleanPoint({ phrase: "p", reason: "r", kind: "add", suggestion: "  ", function: "nope", disposition: "maybe", note: 4 }), { phrase: "p", reason: "r" });
    assert.equal(cleanPoint({ phrase: "", reason: "no place and no words" }), null);
    assert.equal(cleanPoint({ phrase: "p" }), null);
    assert.equal(cleanPoint("junk"), null);
  });

  it("tells the tutor, the short log, and the disclosure what was decided about each one", () => {
    const decided = notePoint(decidePoint(decidePoint(decidePoint(entry, 0, "used", "p"), 1, "unused", "p"), 2, "adapted", "p"), 2, "Used my own example.", "p");
    assert.deepEqual(writerNotesFrom([decided]), [
      {
        text: "Asked: Is this clear? Used the suggestion “it affects their grades”. Did not use the suggestion “social media is bad”. Adapted the suggestion “Some teens use it to study.”: Used my own example.",
        disposition: "",
      },
    ]);

    const line = logLine(decided);
    assert.equal(line.marked, "1 used · 1 adapted · 1 not used");
    assert.equal(line.note, "Used my own example.");

    const text = buildDisclosure(emptyProject(), [decided]);
    assert.match(text, /Suggestion 1 from the tutor: “it effects there grades” Word-level slips\./);
    assert.match(text, /Wording it proposed instead: “it affects their grades”/);
    assert.match(text, /Suggestion 3 from the tutor: A counterexample would help\./);
    assert.match(text, /Words it proposed adding: “Some teens use it to study\.”/);
    assert.match(text, /What I decided about suggestion 1: Used\n/);
    assert.match(text, /What I decided about suggestion 2: Didn’t use\n/);
    assert.match(text, /What I decided about suggestion 3: Adapted\. Used my own example\./);
    assert.equal(text.includes("What I decided: "), false);
    assert.match(buildDisclosure(emptyProject(), [entry]), /What I decided about suggestion 1: Not marked yet/);
    // The decisions are left out with the rest of the note when the writer excludes it.
    assert.equal(buildDisclosure(emptyProject(), [{ ...decided, includeNote: false }]).includes("What I decided"), false);
  });
});

describe("putting a suggestion into the page", () => {
  const html = '<p>It <b>effects there</b> grades &amp; sleep.</p><p>Many&nbsp;studies agree.</p>';

  it("replaces words in a formatted page and keeps the formatting around them", () => {
    assert.equal(plainText(html), "It effects there grades & sleep.\nMany studies agree.\n");
    // Inside one mark, across the end of one, and across an entity.
    assert.equal(replaceInPage(html, "effects there", "affects their"), '<p>It <b>affects their</b> grades &amp; sleep.</p><p>Many&nbsp;studies agree.</p>');
    assert.equal(replaceInPage(html, "there grades", "their marks"), '<p>It <b>effects their marks</b> &amp; sleep.</p><p>Many&nbsp;studies agree.</p>');
    assert.equal(replaceInPage(html, "grades & sleep", "grades <and> rest"), '<p>It <b>effects there</b> grades &lt;and&gt; rest.</p><p>Many&nbsp;studies agree.</p>');
    assert.equal(replaceInPage(html, "Many studies", "Three studies"), '<p>It <b>effects there</b> grades &amp; sleep.</p><p>Three studies agree.</p>');
    assert.equal(plainText(replaceInPage(html, "It effects there grades", "It affects their grades") ?? ""), "It affects their grades & sleep.\nMany studies agree.\n");
    // Words that are not there, or that run across two paragraphs, are not found.
    assert.equal(replaceInPage(html, "not here", "x"), null);
    assert.equal(replaceInPage(html, "sleep. Many", "x"), null);
    assert.equal(replaceInPage(html, "", "x"), null);
    // A plain page is changed as plain words.
    assert.equal(replaceInPage("Sleep matters <3 for teens.", "matters <3", "matters most"), "Sleep matters most for teens.");
    assert.equal(replaceInPage("<p>a</p><style>p{color:red}</style><p>color me</p>", "color", "paint"), "<p>a</p><style>p{color:red}</style><p>paint me</p>");
  });

  it("adds words after a place with the spacing they need, and takes them back out", () => {
    const added = insertInPage(html, "grades & sleep.", "That matters for the board.");
    assert.equal(added, '<p>It <b>effects there</b> grades &amp; sleep. That matters for the board.</p><p>Many&nbsp;studies agree.</p>');
    assert.equal(removeFromPage(added ?? "", "That matters for the board."), html);
    // In the middle of a sentence, a space goes on both sides, and punctuation hugs the place.
    assert.equal(insertInPage("Buses run early. Teens sleep late.", "Buses", "and trains"), "Buses and trains run early. Teens sleep late.");
    assert.equal(removeFromPage("Buses and trains run early. Teens sleep late.", "and trains"), "Buses run early. Teens sleep late.");
    assert.equal(insertInPage("Buses run early", "early", ", which costs sleep"), "Buses run early, which costs sleep");
    assert.equal(insertInPage(html, "not here", "x"), null);
    assert.equal(removeFromPage(html, "not here"), null);
    assert.equal(removeFromPage("<p>One.</p><p>Added line.</p>", "Added line."), "<p>One.</p>");
  });

  const T0 = "2026-03-01T12:00:00.000Z";
  const base = () => ({
    ...emptyProject(),
    brainstormDoc: "<p>Sleep is a topic.</p>",
    sections: [
      { id: "a", title: "Intro", note: "" },
      { id: "b", title: "Body", note: "" },
    ],
    drafts: { a: "<p>Teens are <i>tired</i>.</p>", b: "It effects there grades. Buses run early." },
    log: [
      {
        ...blankEntry("log_r"),
        step: "revise" as const,
        sectionId: "whole",
        source: "gemini" as const,
        points: [
          { phrase: "effects there grades", reason: "Slips.", kind: "revise" as const, suggestion: "affects their grades", function: "surface" as const },
          { phrase: "Buses run early.", reason: "Say why it matters.", kind: "add" as const, suggestion: "That is the board’s main worry.", function: "reasoning" as const },
          { phrase: "Teens are tired", reason: "Only a place to look." },
          { phrase: "", reason: "A start.", kind: "add" as const, suggestion: "No place for this one.", function: "idea" as const },
        ],
      },
    ],
  });
  const context = { draft: "Intro\n\nTeens are tired.\n\nBody\n\nIt effects there grades. Buses run early.", now: T0, versionId: "v1" };

  it("finds the part of the project a suggestion belongs to", () => {
    const project = base();
    const points = project.log[0].points!;
    assert.equal(applySuggestion(project, "revise", "whole", points[0])?.drafts.b, "It affects their grades. Buses run early.");
    assert.equal(applySuggestion(project, "revise", "b", points[0])?.drafts.b, "It affects their grades. Buses run early.");
    // Only the open section is searched.
    assert.equal(applySuggestion(project, "revise", "a", points[0]), null);
    assert.equal(applySuggestion(project, "revise", "whole", points[2]), null);
    // An addition with no place goes at the end of the one open part, and nowhere when several are open.
    assert.equal(applySuggestion(project, "revise", "whole", points[3]), null);
    assert.equal(applySuggestion(project, "revise", "a", points[3])?.drafts.a, "<p>Teens are <i>tired</i>.</p><p>No place for this one.</p>");
    assert.equal(applySuggestion(project, "brainstorm", "brainstorm", points[3])?.brainstormDoc, "<p>Sleep is a topic.</p><p>No place for this one.</p>");
    const start = { phrase: "Sleep is a topic", reason: "r", kind: "revise" as const, suggestion: "Sleep is my topic" };
    assert.equal(applySuggestion(project, "brainstorm", "brainstorm", start)?.brainstormDoc, "<p>Sleep is my topic.</p>");
    const title = { phrase: "Body", reason: "r", kind: "revise" as const, suggestion: "Evidence" };
    assert.deepEqual(applySuggestion(project, "outline", "outline", title)?.sections.map((section) => section.title), ["Intro", "Evidence"]);
    const applied = applySuggestion(project, "revise", "whole", points[1])!;
    assert.equal(applied.drafts.b, "It effects there grades. Buses run early. That is the board’s main worry.");
    assert.deepEqual(revertSuggestion(applied, "revise", "whole", points[1])?.drafts, project.drafts);
  });

  it("puts the words in on Use, keeps the draft as it was first, and takes them out when Use is undone", () => {
    const used = chooseSuggestion(base(), "log_r", 0, "used", context);
    assert.equal(used.outcome, "applied");
    assert.equal(used.project.drafts.b, "It affects their grades. Buses run early.");
    assert.deepEqual(used.project.log[0].points?.[0].disposition, "used");
    assert.equal(used.project.log[0].points?.[0].applied, true);
    assert.equal(used.project.log[0].afterText, context.draft.replace("effects there grades", "affects their grades"));
    // The edit history holds the draft from before the tutor's words went in.
    assert.deepEqual(used.project.revisions.map((item) => [item.id, item.kind, item.sections[1].text]), [["v1", "auto", "It effects there grades. Buses run early."]]);

    const undone = chooseSuggestion(used.project, "log_r", 0, "used", { ...context, draft: used.project.log[0].afterText, versionId: "v2" });
    assert.equal(undone.outcome, "reverted");
    assert.equal(undone.project.drafts.b, "It effects there grades. Buses run early.");
    assert.equal(undone.project.log[0].points?.[0].disposition, undefined);
    assert.equal("applied" in (undone.project.log[0].points?.[0] ?? {}), false);
    assert.equal(undone.project.log[0].afterText, context.draft);

    // Don’t use after Use takes the words out as well. Adapt leaves them in for the writer to change.
    assert.equal(chooseSuggestion(used.project, "log_r", 0, "unused", context).project.drafts.b, "It effects there grades. Buses run early.");
    const adapted = chooseSuggestion(used.project, "log_r", 0, "adapted", context);
    assert.equal(adapted.outcome, "recorded");
    assert.equal(adapted.project.drafts.b, "It affects their grades. Buses run early.");
    assert.equal(adapted.project.log[0].points?.[0].applied, true);
  });

  it("only records the choice when there is nothing to put in, or nowhere to put it", () => {
    // Adapt and Don’t use never touch the page, and neither does Use on a suggestion with no words.
    for (const [index, choice] of [[0, "adapted"], [0, "unused"], [2, "used"]] as const) {
      const result = chooseSuggestion(base(), "log_r", index, choice, context);
      assert.equal(result.outcome, "recorded");
      assert.deepEqual(result.project.drafts, base().drafts);
      assert.equal(result.project.log[0].points?.[index].disposition, choice);
      assert.deepEqual(result.project.revisions, []);
    }
    // The place was rewritten since the tutor replied.
    const moved = { ...base(), drafts: { a: "<p>Teens are tired.</p>", b: "Grades suffer. Buses run early." } };
    const missing = chooseSuggestion(moved, "log_r", 0, "used", context);
    assert.equal(missing.outcome, "missing");
    assert.deepEqual(missing.project.drafts, moved.drafts);
    assert.equal(missing.project.log[0].points?.[0].disposition, "used");
    assert.equal("applied" in (missing.project.log[0].points?.[0] ?? {}), false);
    assert.deepEqual(missing.project.revisions, []);
    // The words were put in and then edited by the writer, so undoing leaves them.
    const used = chooseSuggestion(base(), "log_r", 0, "used", context).project;
    const edited = { ...used, drafts: { ...used.drafts, b: "It really affects grades. Buses run early." } };
    const kept = chooseSuggestion(edited, "log_r", 0, "unused", context);
    assert.equal(kept.outcome, "kept");
    assert.equal(kept.project.drafts.b, "It really affects grades. Buses run early.");
    assert.equal(kept.project.log[0].points?.[0].disposition, "unused");
    assert.equal("applied" in (kept.project.log[0].points?.[0] ?? {}), false);
    assert.equal(chooseSuggestion(base(), "nope", 0, "used", context).outcome, "recorded");

    // What was put in is saved with the project and shown in the disclosure.
    const saved = normalizeProject(JSON.parse(JSON.stringify(used)));
    assert.equal(saved.log[0].points?.[0].applied, true);
    assert.match(buildDisclosure(saved, [{ ...saved.log[0], includeNote: true }]), /suggestion 1: Used, put into my page as the tutor worded it/);
  });
});

describe("exporting the finished piece", () => {
  it("puts the title, the sections with words in them, and the sources together", () => {
    const project = sampleEssayProject();
    const piece = buildExport(project, DEFAULT_EXPORT_OPTIONS);
    assert.equal(piece.title, "Sample: Should school start later?");
    assert.equal(piece.fileBase, "sample-should-school-start-later");
    assert.equal(piece.style, "APA");
    assert.ok(piece.words > 300);
    assert.ok(piece.text.startsWith("Sample: Should school start later?\n\nIntroduction\n\nSince the beginning of time"));
    assert.match(piece.html, /^<p data-role="title">Sample: Should school start later\?<\/p>\n<h2 data-role="heading">Introduction<\/h2>/);
    // The sources come last, alphabetical, under the name the style gives the list.
    const entries = referenceEntries(project);
    assert.equal(entries.length, project.sources.length);
    assert.deepEqual(entries, [...entries].sort((a, b) => a.localeCompare(b)));
    assert.ok(piece.text.trimEnd().endsWith(entries[entries.length - 1]));
    assert.match(piece.text, /\n\nReferences\n\nAmerican Academy of Pediatrics\./);
    assert.equal(piece.html.match(/data-role="reference"/g)?.length, entries.length);

    // Each part can be left out.
    const bare = buildExport(project, { title: false, headings: false, references: false });
    assert.ok(bare.text.startsWith("Since the beginning of time"));
    assert.doesNotMatch(bare.html, /data-role/);
    assert.doesNotMatch(bare.text, /References/);
    assert.equal(bare.words, piece.words);

    // An empty section is skipped, heading and all, and a missing title has a stand-in.
    const thin = { ...project, title: "  ", drafts: { ...project.drafts, sec_sleep: "<p><br></p>" }, sources: [] };
    const short = buildExport(thin, DEFAULT_EXPORT_OPTIONS);
    assert.equal(short.title, "Untitled");
    assert.equal(short.fileBase, "untitled");
    assert.doesNotMatch(short.text, /Why teens are tired/);
    assert.doesNotMatch(short.text, /References/);
    assert.equal(buildExport({ ...project, drafts: {} }, { title: false, headings: true, references: false }).words, 0);
  });

  it("names the list of sources and the file by the style and the title", () => {
    assert.equal(referenceHeading("APA"), "References");
    assert.equal(referenceHeading("MLA"), "Works Cited");
    assert.equal(referenceHeading("Chicago"), "Bibliography");
    assert.equal(exportFileBase("Café “Révolution”: a history / part 2"), "cafe-revolution-a-history-part-2");
    assert.equal(exportFileBase("???"), "writing");
    assert.ok(exportFileBase("word ".repeat(40)).length <= 60);
    assert.doesNotMatch(exportFileBase("word ".repeat(40)), /-$/);
  });

  it("keeps formatted and plain pages, and scales sizes chosen on the page", () => {
    const project = {
      ...emptyProject(),
      title: "Sizes <and> marks",
      sections: [
        { id: "a", title: "One & two", note: "" },
        { id: "b", title: "", note: "" },
      ],
      drafts: {
        a: '<p style="text-indent: 0.5in">Normal and <span style="font-size: 24px">large</span>, with 18px left alone in the words.</p>',
        b: "First plain paragraph.\nSecond line.\n\nSecond paragraph, 5 > 3.",
      },
    };
    const cleaned: string[] = [];
    const piece = buildExport(project, DEFAULT_EXPORT_OPTIONS, (html) => {
      cleaned.push(html);
      return html;
    });
    assert.equal(cleaned.length, 2);
    assert.match(piece.html, /<p data-role="title">Sizes &lt;and&gt; marks<\/p>/);
    assert.match(piece.html, /<h2 data-role="heading">One &amp; two<\/h2>/);
    assert.match(piece.html, /font-size: 16pt">large/);
    assert.match(piece.html, /with 18px left alone in the words/);
    assert.match(piece.html, /<p>First plain paragraph\.<br>Second line\.<\/p><p>Second paragraph, 5 &gt; 3\.<\/p>/);
    assert.equal(piece.words, 20);

    const page = exportPage(piece);
    assert.ok(page.startsWith("<!DOCTYPE html>"));
    assert.match(page, /<title>Sizes &lt;and&gt; marks<\/title>/);
    assert.match(page, /font-size: 12pt; line-height: 2/);
    assert.match(page, /@page \{ size: letter; margin: 1in; \}/);
    // MLA and Chicago leave the title plain. APA makes it bold.
    assert.match(page, /p\[data-role='title'\] \{[^}]*font-weight: normal/);
    assert.match(exportPage({ ...piece, style: "APA" }), /p\[data-role='title'\] \{[^}]*font-weight: bold/);

    // A paste drops the style sheet, so the clipboard copy carries its layout on each element.
    const pasted = exportClipboardHtml({ ...piece, html: `${piece.html}\n<p data-role="references-title">Works Cited</p>\n<p data-role="reference">Author. Title.</p>` });
    assert.ok(pasted.startsWith(`<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2`));
    assert.match(pasted, /<p style="margin: 0; text-align: center; font-weight: normal">Sizes &lt;and&gt; marks<\/p>/);
    assert.match(pasted, /<h2 style="margin: 0; font-size: 12pt; font-weight: bold">One &amp; two<\/h2>/);
    assert.match(pasted, /<p style="margin: 0; padding-left: 0\.5in; text-indent: -0\.5in">Author\. Title\.<\/p>/);
    assert.doesNotMatch(pasted, /data-role|<style/);
  });

  it("reads the page's HTML, closing what was left open", () => {
    const tree = parseHtml('<p class="a" data-x=\'1 &amp; 2\'>One <b>two<i>three</b> four<p>Five<br>six &lt;&#233;&#x1F600;&gt;');
    assert.equal(tree.children.length, 2);
    const [first, second] = tree.children;
    assert.ok(typeof first !== "string" && typeof second !== "string");
    assert.equal(first.tag, "p");
    assert.deepEqual(first.attrs, { class: "a", "data-x": "1 & 2" });
    assert.equal(second.children[2], "six <é😀>");
  });

  it("writes a Word document the app's own reader can open again", () => {
    const html = [
      '<p data-role="title">A &amp; B</p>',
      '<h2 data-role="heading">Part one</h2>',
      '<h2 style="text-align: center">A heading typed on the page</h2>',
      '<p style="text-indent: 0.5in; line-height: 1.5">Plain, <b>bold</b>, <i>italic</i>, <u>under</u>, <s>struck</s>, x<sup>2</sup>, H<sub>2</sub>O, <span style="color: rgb(200, 0, 0)">red</span>, <span style="font-size: 16pt; font-family: Arial, sans-serif">big</span>, and a <a href="https://example.org/a?b=1&amp;c=2">link</a>.</p>',
      '<p style="text-align: right">Right<br>aligned</p>',
      "<ul><li>Bullet<ul><li>Nested</li></ul></li></ul><ol><li>First</li><li>Second</li></ol><p>Between</p><ol><li>Again</li></ol>",
      "<blockquote>Quoted</blockquote><hr>",
      '<table><tbody><tr><th>Head</th><td>Cell</td></tr><tr><td colspan="2">Wide</td></tr></tbody></table>',
      '<p>Picture <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAGCAYAAAD68A/GAAAAFElEQVR42mP8z8Dwn4EIwDiqkL4KAV6sC/3mOkqvAAAAAElFTkSuQmCC" alt="Ten by six"></p>',
      '<p data-role="references-title">References</p>',
      '<p data-role="reference">Author, A. (2020). Title.</p>',
    ].join("\n");
    const piece = { title: "A & B", fileBase: "a-b", style: "APA" as const, html, text: "", words: 0 };
    const parts = docxParts(piece);
    const body = String(parts["word/document.xml"]);
    // Well-formed: every tag that opens is closed, in order.
    for (const [name, part] of Object.entries(parts)) {
      if (typeof part !== "string") continue;
      const open: string[] = [];
      for (const tag of part.matchAll(/<(\/?)([A-Za-z][\w:.]*)(?:\s[^<>]*?)?(\/?)>/g)) {
        if (tag[3]) continue;
        if (tag[1]) assert.equal(open.pop(), tag[2], `${name}: </${tag[2]}> closes the wrong tag`);
        else open.push(tag[2]);
      }
      assert.deepEqual(open, [], `${name}: tags left open`);
    }
    assert.match(body, /<w:pStyle w:val="Title"\/>.*?<w:t xml:space="preserve">A &amp; B<\/w:t>/);
    assert.match(body, /<w:pStyle w:val="SectionHeading"\/>/);
    assert.match(body, /<w:pStyle w:val="Heading2"\/><w:spacing w:after="0"\/><w:jc w:val="center"\/>/);
    assert.match(body, /<w:spacing w:after="0" w:line="360" w:lineRule="auto"\/><w:ind w:left="0" w:firstLine="720"\/>/);
    assert.match(body, /<w:rPr><w:rFonts w:ascii="Arial"[^>]*\/><w:sz w:val="32"\/><w:szCs w:val="32"\/><\/w:rPr><w:t xml:space="preserve">big<\/w:t>/);
    assert.match(body, /<w:color w:val="C80000"\/>/);
    assert.match(body, /<w:hyperlink r:id="rLink1">/);
    assert.match(String(parts["word/_rels/document.xml.rels"]), /Target="https:\/\/example\.org\/a\?b=1&amp;c=2" TargetMode="External"/);
    // Bullets share one list. Each numbered list has its own, so each starts at 1.
    assert.deepEqual([...body.matchAll(/<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d)"\/>/g)].map((match) => `${match[2]}.${match[1]}`), ["1.0", "1.1", "2.0", "2.0", "3.0"]);
    assert.match(String(parts["word/numbering.xml"]), /<w:num w:numId="3">/);
    assert.match(body, /<w:gridSpan w:val="2"\/>/);
    assert.match(body, /<wp:extent cx="95250" cy="57150"\/>/);
    assert.ok(parts["word/media/image1.png"] instanceof Uint8Array);
    // The sources start a new page, each with a hanging indent.
    assert.match(body, /<w:pStyle w:val="ReferencesTitle"\/><w:pageBreakBefore\/>/);
    assert.match(body, /<w:ind w:left="720" w:hanging="720"\/><\/w:pPr><w:r><w:t xml:space="preserve">Author, A\. \(2020\)\. Title\.<\/w:t>/);
    assert.match(String(parts["word/styles.xml"]), /w:ascii="Times New Roman".*<w:sz w:val="24"\/>.*w:line="480"/);

    const file = Buffer.from(exportDocx(piece));
    assert.equal(file.readUInt32LE(0), 0x04034b50);
    const text = docxToText(file) ?? "";
    for (const words of ["A & B", "Part one", "Plain, bold, italic, under, struck, x2, H2O, red, big, and a link.", "Nested", "Again", "Quoted", "Wide", "Author, A. (2020). Title."]) {
      assert.ok(text.includes(words), `missing: ${words}`);
    }
    const back = docxToHtml(file) ?? "";
    assert.match(back, /<strong>bold<\/strong>, <em>italic<\/em>, <u>under<\/u>, <s>struck<\/s>, x<sup>2<\/sup>, H<sub>2<\/sub>O/);
    assert.match(back, /<a href="https:\/\/example\.org\/a\?b=1&amp;c=2">link<\/a>/);
    assert.match(back, /<ul><li>Bullet<ul><li>Nested<\/li><\/ul><\/li><\/ul><ol><li>First<\/li><li>Second<\/li><\/ol>/);

    // The whole sample essay makes a document with every paragraph in it.
    const sample = buildExport(sampleEssayProject(), DEFAULT_EXPORT_OPTIONS);
    const sampleText = docxToText(Buffer.from(exportDocx(sample))) ?? "";
    assert.ok(sampleText.includes("Since the beginning of time, teenagers have been tired."));
    assert.ok(sampleText.includes("Hopefully the school board will think about this issue and do the right thing."));
    assert.ok(sampleText.includes("American Academy of Pediatrics. (2014)."));
  });

  it("stores files in a zip with the right sizes and checksums", () => {
    const zip = Buffer.from(zipStore({ "a.txt": "hello", "dir/b.bin": new Uint8Array([1, 2, 3]) }));
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    // The checksum of "hello" is a known value.
    assert.equal(zip.readUInt32LE(14), 0x3610a686);
    assert.equal(zip.readUInt32LE(18), 5);
    assert.equal(zip.toString("utf8", 30, 35), "a.txt");
    assert.equal(zip.toString("utf8", 35, 40), "hello");
    const end = zip.length - 22;
    assert.equal(zip.readUInt32LE(end), 0x06054b50);
    assert.equal(zip.readUInt16LE(end + 10), 2);
    const directory = zip.readUInt32LE(end + 16);
    assert.equal(zip.readUInt32LE(directory), 0x02014b50);
    assert.equal(directory + zip.readUInt32LE(end + 12), end);
  });
});

describe("usage limits", () => {
  it("limits Gemini questions per visitor, without counting a refused request", () => {
    const perTenMinutes = GEMINI_LIMITS.tutor[0].limit;
    for (let i = 0; i < perTenMinutes; i++) assert.equal(allowGemini("tutor", "visitor-a"), true);
    assert.equal(allowGemini("tutor", "visitor-a"), false);
    assert.equal(allowGemini("tutor", "visitor-b"), true);
  });

  it("counts nothing when any one rule is full", () => {
    const rules = [
      { key: "test:wide", limit: 5, windowMs: 60_000 },
      { key: "test:narrow", limit: 1, windowMs: 60_000 },
    ];
    assert.equal(allowRates(rules), true);
    assert.equal(allowRates(rules), false);
    assert.equal(allowRates([rules[0]]), true);
    assert.equal(allowRates([rules[0]]), true);
    assert.equal(allowRates([rules[0]]), true);
    assert.equal(allowRates([rules[0]]), true);
    assert.equal(allowRates([rules[0]]), false);
  });

  it("tells visitors apart by the address the host reports", () => {
    assert.equal(visitorId(new Request("http://x/", { headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" } })), "203.0.113.5");
    assert.equal(visitorId(new Request("http://x/", { headers: { "x-real-ip": "198.51.100.7" } })), "198.51.100.7");
    assert.equal(visitorId(new Request("http://x/")), "local");
  });
});
