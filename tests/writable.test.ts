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
import { emptyProject, normalizeProject, sampleProject } from "../lib/project-data";
import { sampleEssayProject } from "../lib/sample-essay";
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
import { offlineStructure, sanitizeStructure, structureMessages } from "../lib/structure";
import { highlightHtml, locatePhrase } from "../lib/text";
import { TUTOR_SCHEMA, parseModelJson, sanitizeFeedback, sanitizePoints, tutorMessages } from "../lib/tutor-prompt";
import { allowanceInstructions, showOffloadingWarning, tutorDecision } from "../lib/tutor-allowance";
import { DEFAULT_TUTOR_ALLOWANCE } from "../lib/types";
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
    assert.match(allowanceInstructions(DEFAULT_TUTOR_ALLOWANCE), /Reasoning is not allowed/);
    const denied = tutorDecision(DEFAULT_TUTOR_ALLOWANCE, [], "structural");
    assert.equal(denied.accepted, false);
    assert.match(denied.reason, /Structure is not allowed/);
    assert.match(denied.reason, /Allowed: Surface/);
    assert.match(denied.reason, /Not allowed: Structure, Idea, Reasoning/);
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
    assert.equal(geminiModel(undefined), "gemini-3.5-flash");
    assert.equal(geminiModel("gemini-2.5-pro"), "gemini-2.5-pro");
    assert.equal(geminiModel("../other"), "gemini-3.5-flash");
    assert.equal(
      geminiEndpoint("gemini-3.5-flash"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent",
    );
    assert.deepEqual(geminiModels("gemini-flash-latest"), ["gemini-flash-latest", "gemini-flash-lite-latest"]);
    assert.equal(geminiModels(undefined)[0], "gemini-3.5-flash");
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
    assert.deepEqual(retired, { ok: true, text: "{}", model: "gemini-flash-latest" });
    assert.deepEqual(calls, [
      { model: "gemini-old", schema: true, thinking: true },
      { model: "gemini-flash-latest", schema: true, thinking: true },
      { model: "gemini-flash-latest", schema: false, thinking: false },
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

  it("moves a card within, between, and into new columns without losing or doubling one", () => {
    const start = withTwo();
    assert.equal(placed(start), "paper | shelf+tutor+refer:a+refer:b");

    const above = moveDeskCard(start, "refer:b", { kind: "card", columnId: "col-2", before: "shelf" });
    assert.equal(placed(above), "paper | refer:b+shelf+tutor+refer:a");

    const under = moveDeskCard(start, "tutor", { kind: "card", columnId: "col-1", before: null });
    assert.equal(placed(under), "paper+tutor | shelf+refer:a+refer:b");

    const left = moveDeskCard(start, "refer:a", { kind: "column", before: "col-1" });
    assert.equal(placed(left), "refer:a | paper | shelf+tutor+refer:b");
    assert.equal(new Set(left.columns.map((column) => column.id)).size, 3);

    // A column emptied by a move is removed.
    const merged = moveDeskCard(left, "refer:a", { kind: "card", columnId: "col-1", before: "paper" });
    assert.equal(placed(merged), "refer:a+paper | shelf+tutor+refer:b");

    for (const layout of [above, under, left, merged]) everyCardOnce(layout);
    assert.equal(moveDeskCard(start, "tutor", { kind: "card", columnId: "missing", before: null }), start);
    assert.equal(moveDeskCard(start, "tutor", { kind: "card", columnId: "col-2", before: "tutor" }), start);
  });

  it("opens several reference cards, up to a limit, and removes one cleanly", () => {
    let layout = withTwo();
    assert.deepEqual(layout.refs, [
      { id: "a", token: "brainstorm" },
      { id: "b", token: "outline" },
    ]);
    assert.equal(addReference(layout, "a", "research"), layout);
    assert.deepEqual(setReferenceToken(layout, "b", "research").refs[1], { id: "b", token: "research" });

    layout = setCardHeight(moveDeskCard(layout, "refer:a", { kind: "column", before: null }), "refer:a", 300);
    assert.equal(placed(layout), "paper | shelf+tutor+refer:b | refer:a");
    const closed = removeReference(layout, "a");
    assert.equal(placed(closed), "paper | shelf+tutor+refer:b");
    assert.deepEqual(closed.heights, {});
    assert.deepEqual(closed.refs, [{ id: "b", token: "outline" }]);
    assert.equal(removeReference(closed, "a"), closed);
    everyCardOnce(closed);

    for (const id of ["c", "d", "e", "f", "g", "h"]) layout = addReference(layout, id, "draft");
    assert.equal(layout.refs.length, 6);
    everyCardOnce(layout);
    assert.equal(referenceId(referenceCard("x_1")), "x_1");
    assert.equal(referenceId("tutor"), null);
  });

  it("never makes more than six columns", () => {
    let layout = defaultLayout(true);
    for (const id of ["a", "b", "c", "d"]) {
      layout = moveDeskCard(addReference(layout, id, "draft"), `refer:${id}`, { kind: "column", before: null });
    }
    assert.equal(layout.columns.length, 6);
    assert.equal(placed(layout), "paper | shelf | tutor | refer:a | refer:b | refer:c+refer:d");
    // A seventh column is refused, but a card alone in its column can still move to a new place.
    assert.equal(moveDeskCard(layout, "refer:c", { kind: "column", before: "col-1" }), layout);
    assert.equal(placed(moveDeskCard(layout, "refer:a", { kind: "column", before: "col-1" })), "refer:a | paper | shelf | tutor | refer:b | refer:c+refer:d");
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
    assert.deepEqual(showCard(start, "tutor", false).hidden, ["tutor"]);
    assert.deepEqual(showCard(showCard(start, "tutor", false), "tutor", true).hidden, []);
    assert.equal(showCard(start, "paper", false), start);
    assert.equal(showCard(start, "refer:a", false), start);
  });

  it("keeps the writing companion off the workspace until it is added", () => {
    const start = defaultLayout(false);
    assert.equal(isCardShown(start, "companion"), false);
    assert.equal(isCardShown(start, "tutor"), true);
    const added = showCard(start, "companion", true);
    assert.equal(placed(added), "paper | shelf+tutor+companion");
    assert.equal(isCardShown(added, "companion"), true);
    assert.equal(placed(showCard(added, "companion", true)), "paper | shelf+tutor+companion");

    // Closing keeps its place, so it comes back where the writer left it.
    const moved = moveDeskCard(added, "companion", { kind: "column", before: "col-1" });
    const closed = showCard(moved, "companion", false);
    assert.equal(isCardShown(closed, "companion"), false);
    assert.equal(placed(showCard(closed, "companion", true)), "companion | paper | shelf+tutor");

    // A saved layout without it stays without it, and one with it keeps it.
    assert.equal(placed(normalizeLayout(JSON.parse(JSON.stringify(start)), start)), "paper | shelf+tutor");
    const reloaded = normalizeLayout(JSON.parse(JSON.stringify(closed)), start);
    assert.equal(placed(reloaded), "companion | paper | shelf+tutor");
    assert.deepEqual(reloaded.hidden, ["companion"]);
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
    assert.match(messages.system, /Reasoning is not allowed/);
    assert.match(messages.system, /Surface is allowed/);
    assert.match(messages.system, /points is a list of up to four places/);
    assert.match(messages.system, /Point only at a problem that an allowed function covers/);
    assert.deepEqual(TUTOR_SCHEMA.required.includes("points"), true);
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

