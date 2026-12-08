import { DEFAULT_TUTOR_ALLOWANCE, type StepKey, type TutorAllowance, type TutorFunctionId } from "@/lib/types";
import { exactPhrase } from "@/lib/text";
import type { WriterNote } from "@/lib/writer-guidance";

export interface TutorContext {
  step: StepKey;
  helpKind: string;
  studentRequest: string;
  selection: string;
  assignmentPrompt: string;
  researchQuestion: string;
  writingFor: string;
  helpOn: string;
  claim: string;
  sourceNotes: string;
  sources: {
    title: string;
    authors: string;
    year: string;
    abstract: string;
    notes: string;
    kind: string;
  }[];
  draft: string;
  outline: string[];
  style: string;
  instructorFeedback: string;
  revisionPriority: string;
  revisionPass: "argument" | "sentences";
  sectionTitle: string;
  unmatchedCitations: string[];
  missingCitationNotes: string[];
  allowed: TutorAllowance;
  bypass: TutorFunctionId[];
  rulingNote: string;
  writerNotes: WriterNote[];
}

export interface TutorFeedback {
  label: string;
  quotedPhrase: string;
  feedback: string;
  why: string;
  nextAction: string;
  ruling?: string;
  rulingAccepted?: boolean;
  rulingFunction?: TutorFunctionId | "";
}

const OTHER_TOPIC =
  "On a different topic, the move looks like this. Claim: a community garden changes a block only if neighbors make a decision they would not have made otherwise. Evidence: a survey found that gardeners talked with people they had not known. The bridge, which you would write yourself: that conversation matters for the claim only if it changed a vote, a budget, or a rule. Apply that bridge to your own source. Do not copy the garden example into the paper.";

function quote(ctx: TutorContext) {
  return exactPhrase(ctx.draft, ctx.selection);
}

function interestFromQuestion(ctx: TutorContext) {
  const source =
    ctx.helpOn.trim() ||
    ctx.writingFor.trim() ||
    ctx.researchQuestion.trim() ||
    ctx.claim.trim() ||
    ctx.assignmentPrompt.trim();
  if (!source) return "the change you care about";
  const sentence = source.split(/(?<=[.?!])\s/)[0] ?? source;
  return sentence.length > 140 ? `${sentence.slice(0, 140).trimEnd()}…` : sentence;
}

function brainstorm(ctx: TutorContext): TutorFeedback {
  const phrase = quote(ctx);
  if (!ctx.draft.trim()) {
    const help = ctx.helpOn.trim();
    const writingFor = ctx.writingFor.trim();
    const prompt = ctx.assignmentPrompt.trim();
    if (help) {
      const clipped = help.length > 220 ? `${help.slice(0, 220)}…` : help;
      return {
        label: "Start from the help you asked for",
        quotedPhrase: "",
        feedback: `You want help with this: “${clipped}” The page is still empty, so begin with what you already think, in your own words.`,
        why: "The tutor can only work from a thought you have written down.",
        nextAction: "Write one sentence that starts to answer the help you asked for.",
      };
    }
    const noticed = writingFor || prompt;
    return {
      label: "What caught your attention",
      quotedPhrase: "",
      feedback: noticed
        ? `The page is empty, so start from what you are writing for rather than from a topic you think you should have. What caught your attention in this: “${noticed.slice(0, 220)}${noticed.length > 220 ? "…" : ""}”`
        : "The page is empty. What caught your attention in the assignment? Name one demand the prompt makes, even if you have not pasted the prompt in yet.",
      why: "A question you noticed is easier to test than a subject you only recognize.",
      nextAction: "Write one sentence that begins with “I noticed.”",
    };
  }
  const andSentence = ctx.draft
    .split(/(?<=[.?!])\s/)
    .find((sentence) => /\band\b/i.test(sentence) && sentence.trim().length > 40);
  if (andSentence && ctx.draft.includes(andSentence.trim())) {
    const quoted = andSentence.trim().slice(0, 160);
    const usable = ctx.draft.includes(quoted) ? quoted : phrase;
    return {
      label: "Two interests, one question",
      quotedPhrase: usable,
      feedback:
        "You are holding more than one interest in this sentence. Which outcome matters more to your question, and which could you realistically investigate?",
      why: "A paper that tries to follow every interest usually describes them side by side instead of making a claim.",
      nextAction: "Underline one outcome and write, in the margin of this page, what evidence could actually speak to it.",
    };
  }
  return {
    label: "Name the assumption",
    quotedPhrase: phrase,
    feedback: phrase
      ? `This sentence treats “${phrase}” as settled. What would a skeptical reader say you have assumed, and what do you give up if you keep that assumption?`
      : "What assumption is doing the most work in the notes you have so far?",
    why: "An assumption you can name is a choice. An assumption you cannot name runs the draft for you.",
    nextAction: "Add one sentence that begins “I am assuming.”",
  };
}

function research(ctx: TutorContext): TutorFeedback {
  const phrase = quote(ctx);
  const corpus = [
    ctx.sourceNotes,
    ...ctx.sources.flatMap((source) => [source.title, source.abstract, source.notes]),
  ]
    .join(" ")
    .toLowerCase();
  const method = /survey|experiment|interview|ethnograph|regression|trial|dataset|archive|measure|sample/.test(
    corpus,
  );
  const perspective = /student|teacher|worker|reader|local|official|patient|parish/.test(corpus);
  const topic = ctx.sources[0]?.title || "the sources already on your shelf";
  const queries = [
    `${interestFromQuestion(ctx)} empirical study`,
    `${topic} critique OR review`,
    perspective ? `${topic} method` : `${topic} local OR firsthand account`,
  ];
  if (ctx.sources.length === 0) {
    return {
      label: "No sources on the shelf",
      quotedPhrase: phrase,
      feedback: phrase
        ? "The notes mention a question, and the shelf is still empty. A missing source is not the same thing as a missing kind of evidence. What kind of study, document, or testimony would let you judge the change you care about?"
        : "The shelf is empty. Before you hunt for titles, decide what kind of evidence the question needs.",
      why: "Search terms that come from a kind of evidence are narrower than a topic word alone.",
      nextAction: ctx.allowed.idea
        ? `Try one of these searches, then save the record you actually open: ${queries[0]}.`
        : "Name the kind of evidence you need before you search. I will not hand you the direction.",
    };
  }
  const comparisonBase = ctx.sources.some((source) => source.abstract.trim())
    ? "your notes and the abstracts you saved"
    : "your notes";
  if (!method) {
    return {
      label: "A missing kind of evidence",
      quotedPhrase: phrase,
      feedback: `Your sources discuss what people argued or described. I am comparing them from ${comparisonBase}, not from the full studies. What kind of study would let you judge whether ${interestFromQuestion(ctx)} changed?`,
      why: "A missing method is different from a missing viewpoint. You can add another historian and still be unable to judge the change.",
      nextAction: ctx.allowed.idea
        ? `Search for something you can test, not another overview. One query to try: ${queries[0]}.`
        : "Name the kind of study that could test the change. I will not supply the search.",
    };
  }
  if (!perspective) {
    return {
      label: "A missing perspective",
      quotedPhrase: phrase,
      feedback: `The sources you saved, judged from ${comparisonBase}, stay at the level of argument about ${topic}. Whose account of the same event is not here?`,
      why: "Another study with the same kind of distance will repeat the view you already have.",
      nextAction: ctx.allowed.idea
        ? `Try a search that names a person closer to the event: ${queries[2]}.`
        : "Name whose account is missing. I will not supply a new perspective.",
    };
  }
  const first = ctx.sources[0];
  const second = ctx.sources[1];
  return {
    label: "Why the findings differ",
    quotedPhrase: phrase,
    feedback: second
      ? `From ${comparisonBase}: “${first.title}” and “${second.title}” are not yet lined up by what they studied. What did each one actually look at, what did it find, and what difference in method or place might explain a disagreement?`
      : `You have one source firmly on the shelf, “${first.title}.” From ${comparisonBase}, I can see a finding, not a comparison. What would a second source need to study for you to explain a difference?`,
    why: "A reader trusts a contrast when you can say what each source was in a position to see.",
    nextAction: "In the notes, give each source three lines: what it studied, what it found, and what it could not see.",
  };
}

function outline(ctx: TutorContext): TutorFeedback {
  const titles = ctx.outline.map((title) => title.trim()).filter(Boolean);
  const lower = titles.map((title) => title.toLowerCase());
  const phrase = ctx.claim.trim().slice(0, 140);
  const quoted = ctx.draft.includes(phrase) ? phrase : quote(ctx);
  if (!ctx.claim.trim()) {
    return {
      label: "Need a working claim",
      quotedPhrase: "",
      feedback: "The sections do not yet have a question or claim to serve. What are you trying to decide, in one sentence a reader could disagree with?",
      why: "Without that sentence, every section can sound useful and still repeat the same point.",
      nextAction: "Write a working claim above the sections before you add another one.",
    };
  }
  const seen = new Map<string, number>();
  for (const title of lower) seen.set(title, (seen.get(title) ?? 0) + 1);
  const repeated = [...seen.entries()].find(([, count]) => count > 1)?.[0];
  if (repeated) {
    return {
      label: "A repeated point",
      quotedPhrase: quoted,
      feedback: `Two sections are named “${repeated}.” What does the second one add that the first does not?`,
      why: "A repeated heading usually means the evidence is standing in for a new step.",
      nextAction: "Rename the second section for the job it does, or fold it into the first.",
    };
  }
  const policyAt = lower.findIndex((title) => /recommend|policy|solution|proposal|should/.test(title));
  const criteriaAt = lower.findIndex((title) =>
    /criteri|method|evidence|measure|judge|evaluat|how|warrant/.test(title),
  );
  if (policyAt >= 0 && (criteriaAt < 0 || policyAt < criteriaAt)) {
    if (!ctx.allowed.structural) {
      return {
        label: "The order stays with you",
        quotedPhrase: quoted,
        feedback:
          "A recommendation is sitting ahead of the test for it. Structural help is off, so I will not propose a new order. Which part does the reader need before they can judge the recommendation?",
        why: "The order decides when a reader is allowed to evaluate the claim.",
        nextAction: "Write the order you want, then read only the section titles.",
      };
    }
    return {
      label: "Recommendation before a test",
      quotedPhrase: quoted,
      feedback:
        "You plan to recommend a move before explaining how you will judge whether it works. What would the reader need to know before they can assess your recommendation?",
      why: "One order teaches the test and then asks the reader to use it. The other leads with the answer, which is direct, and also asks for trust before the standard is visible.",
      nextAction:
        "Try both orders on paper: criteria then recommendation, or recommendation then criteria. Keep the one your reader can assess.",
    };
  }
  if (titles.length < 2) {
    return {
      label: "A missing step",
      quotedPhrase: quoted,
      feedback: "A claim with a single section has nowhere to go. What does the reader need to understand before they can judge the claim, and what would count as an answer?",
      why: "Those are different jobs. Putting them in one section usually hides the answer inside the background.",
      nextAction: "Add two sections with different jobs, even if the titles are still rough.",
    };
  }
  if (!ctx.allowed.structural) {
    return {
      label: "The order stays with you",
      quotedPhrase: quoted,
      feedback: `The sections are ${titles.join(", ")}. Structural help is off, so I will not propose a sequence. Which section should the reader meet first?`,
      why: "The order is a choice about when the reader is allowed to evaluate you.",
      nextAction: "Write the order yourself, then read only the titles.",
    };
  }
  return {
    label: "Two possible orders",
    quotedPhrase: quoted,
    feedback: `The sections are ${titles.join(", ")}. One order teaches the context before the claim, which is easier for a reader who does not know the material and slower for a reader who wants your point. The other puts the claim first, which makes the stakes obvious and can leave the background feeling late. Which reader are you writing for?`,
    why: "The order is a choice about when the reader is allowed to evaluate you.",
    nextAction: "Move one section and read only the titles aloud. If two titles could trade places without a loss, one of them is not doing its own work.",
  };
}

function draft(ctx: TutorContext): TutorFeedback {
  const phrase = quote(ctx);
  const wantsModel = ctx.helpKind === "model" || /example|model|show me/i.test(ctx.studentRequest);
  if (!ctx.draft.trim()) {
    return {
      label: "Getting started",
      quotedPhrase: "",
      feedback: ctx.claim.trim()
        ? `This section is empty. The working claim is “${ctx.claim.trim().slice(0, 180)}.” What is the one job of ${ctx.sectionTitle || "this section"} that the other sections do not do?`
        : `This section is empty. What is the one job of ${ctx.sectionTitle || "this section"}?`,
      why: "A first sentence that names the section’s job is easier to revise than a first sentence that summarizes a source.",
      nextAction: "Write a plain first sentence that says what this section will decide. Leave the evidence for the next sentence.",
    };
  }
  if (wantsModel) {
    if (!ctx.allowed.idea || !ctx.allowed.reasoning) {
      return {
        label: "The move stays yours",
        quotedPhrase: phrase,
        feedback:
          "I will not generate the example, the warrant, or the logic. After your evidence, what does that finding change about the claim?",
        why: "That bridge is the reasoning. It has to come from you while this function is off.",
        nextAction: "Write one sentence, in your own words, that answers “so what for my claim?”",
      };
    }
    return {
      label: "A move, not your paragraph",
      quotedPhrase: phrase,
      feedback: `The sentence on your page can stay yours. ${OTHER_TOPIC}`,
      why: "A model on your own topic slides into the draft. A model on another topic leaves you the move and not the sentences.",
      nextAction: "Write one bridge sentence after your evidence, in your own words, that answers “so what for my claim?”",
    };
  }
  if (ctx.helpKind === "connect") {
    return {
      label: "The handoff",
      quotedPhrase: phrase,
      feedback: phrase
        ? `“${phrase}” could open a new point or continue the last one. What did the previous paragraph leave unresolved, and does this sentence pick that up?`
        : "What did the previous paragraph leave unresolved?",
      why: "A reader treats a new paragraph as a new step. If the handoff is missing, the evidence looks listed.",
      nextAction: "Add or revise the first sentence so it names the step you are taking from the paragraph before.",
    };
  }
  return {
    label: "Evidence and the claim",
    quotedPhrase: phrase,
    feedback: phrase
      ? `This sentence tells me what is on the page: “${phrase}” How does that finding support the specific claim you made at the start of this paragraph?`
      : "How does the evidence in this section support the claim that opens it?",
    why: "A finding can be accurate and still sit beside the claim instead of answering it.",
    nextAction: "After the evidence, write one sentence that begins “This matters for my claim because.”",
  };
}

function revise(ctx: TutorContext): TutorFeedback {
  const phrase = quote(ctx);
  const instructor = ctx.instructorFeedback.trim();
  const priority = ctx.revisionPriority.trim();
  if (ctx.revisionPass === "sentences" || ctx.helpKind === "sentences") {
    const longSentence = ctx.draft
      .split(/(?<=[.?!])\s/)
      .map((sentence) => sentence.trim())
      .find((sentence) => sentence.split(/\s+/).length > 32 && ctx.draft.includes(sentence));
    const quoted = longSentence ? longSentence.slice(0, 160) : phrase;
    const localExample = ctx.allowed.surface
      ? " A limited example, on another topic: “Gardeners talked more.” Then, as its own sentence, “Those talks changed the vote.”"
      : " Surface help is off, so I will not offer a rewording.";
    return {
      label: "One sentence, one job",
      quotedPhrase: quoted && ctx.draft.includes(quoted) ? quoted : phrase,
      feedback: quoted
        ? `In the sentence-level pass, this line asks the reader to hold several jobs at once. The issue is load, not vocabulary.${localExample} You can split or tighten your sentence. I will not rewrite it.`
        : ctx.allowed.surface
          ? "Read one sentence aloud and ask what single job it has. If you need a model, split a sentence about a community garden vote into two sentences with one job each, then do the same move here."
          : "Read one sentence aloud and ask what single job it has. Surface help is off, so the rewording stays with you.",
      why: "A reader who is still parsing the sentence cannot yet judge the argument.",
      nextAction: "Change one sentence only. Leave a note in the log about what you changed.",
    };
  }
  if (instructor && /summary/i.test(instructor)) {
    const snippet = instructor.length > 80 ? `${instructor.slice(0, 80).trimEnd()}…` : instructor;
    return {
      label: "Summary to a claim",
      quotedPhrase: phrase,
      feedback: `Your instructor wrote “${snippet}.” In this paragraph, where do you move from describing the author’s finding to explaining what it means for your argument?`,
      why: "Summary shows you understood the source. The argument starts at the sentence where you use that understanding.",
      nextAction: priority
        ? `Use your priority — “${priority}” — and mark the first sentence that is yours rather than the source’s.`
        : "Mark the last sentence that only reports a source, and write the next sentence as your own claim about it.",
    };
  }
  if (instructor) {
    return {
      label: "A comment, as a task",
      quotedPhrase: phrase,
      feedback: `Your instructor wrote “${instructor.slice(0, 240)}.” Pointing at ${phrase ? `“${phrase}”` : "this passage"}, the effect on a reader is that the comment stays general until you name the sentence it touches. What can you do in this passage that would answer that comment?`,
      why: "A broad comment becomes useful when it names a place and a change you can finish in one sitting.",
      nextAction: "Turn the comment into one task you can complete in this section, and write that task in your note.",
    };
  }
  return {
    label: "Where the reader stalls",
    quotedPhrase: phrase,
    feedback: phrase
      ? `Reading “${phrase},” I can follow the information and not yet the reason it is here. What should a reader think or question after this sentence that they could not think before it?`
      : "What should a reader be able to do after this section that they could not do before it?",
    why: "Organization problems show up as passages that inform without changing the reader’s position.",
    nextAction: "Name the job of the passage in a few words, then cut or move any sentence that does a different job.",
  };
}

function format(ctx: TutorContext): TutorFeedback {
  const phrase = quote(ctx);
  const unmatched = ctx.unmatchedCitations[0];
  if (unmatched) {
    const name = unmatched.replace(/[()]/g, "").split(/[\s,]/)[0] || "that name";
    return {
      label: "Citation without a source",
      quotedPhrase: ctx.draft.includes(unmatched) ? unmatched : phrase,
      feedback: `This in-text citation points to ${name}, but I can’t find a matching source in your reference list. Which saved source were you citing here?`,
      why: `In ${ctx.style}, a reader uses that name to find one entry. A name with no entry looks like a source you have not accounted for.`,
      nextAction: "Either link the citation to a saved source, or add the source with every field you can confirm. Leave unknown fields blank.",
    };
  }
  const missing = ctx.missingCitationNotes[0];
  if (missing) {
    return {
      label: "Details still open",
      quotedPhrase: phrase,
      feedback: `For ${ctx.style}, this source is not ready to cite. ${missing.replace(/[.\s]*$/, ".")} Those blanks should stay blank until you confirm them. A guess in a reference list is a false trail.`,
      why: "Author, date, title, and location are what a reader uses to find the work. Extra punctuation will not repair a missing one.",
      nextAction: "Confirm one missing field from the source itself, or write “unknown” in your notes so you remember it is open.",
    };
  }
  return {
    label: "Check the match",
    quotedPhrase: phrase,
    feedback: `The style on this desk is ${ctx.style}. I am not inventing a citation. If a sentence names a source, the reference list needs the same author, and every unknown field stays open for you to confirm.`,
    why: "A checklist only helps if the in-text name and the reference entry are the same work.",
    nextAction: "Read one in-text citation and find its entry. If you cannot, that is the next field to fix.",
  };
}

function remember(ctx: TutorContext, feedback: TutorFeedback): TutorFeedback {
  const latest = ctx.writerNotes.find((note) => note.text.trim());
  if (!latest) return feedback;
  const bit = latest.text.length > 180 ? `${latest.text.slice(0, 180).trimEnd()}…` : latest.text;
  const lead =
    latest.disposition === "unused"
      ? `You set the last suggestion aside (${bit}). This note stays off that move.`
      : `Taking your last note into account: “${bit}”`;
  return { ...feedback, feedback: `${lead} ${feedback.feedback}` };
}

export function offlineTutor(ctx: TutorContext): TutorFeedback {
  const allowed = ctx.allowed ?? DEFAULT_TUTOR_ALLOWANCE;
  const notes = ctx.writerNotes ?? [];
  const ready = { ...ctx, allowed, writerNotes: notes };
  const feedback =
    ready.step === "brainstorm"
      ? brainstorm(ready)
      : ready.step === "research"
        ? research(ready)
        : ready.step === "outline"
          ? outline(ready)
          : ready.step === "draft"
            ? draft(ready)
            : ready.step === "revise"
              ? revise(ready)
              : format(ready);
  return remember(ready, feedback);
}
