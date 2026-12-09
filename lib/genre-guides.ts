export const GENRE_IDS = [
  "argumentative-essay",
  "case-study",
  "literary-analysis",
  "literature-review",
  "research-report",
  "research-proposal",
] as const;

export type GenreId = (typeof GENRE_IDS)[number];

export interface GuideSource {
  title: string;
  publisher: string;
  url: string;
}

export interface GuideFrame {
  heading: string;
  /** Ordered frames are a sequence; unordered ones are alternatives. */
  ordered: boolean;
  parts: { name: string; does: string }[];
}

export interface GenreGuide {
  id: GenreId;
  label: string;
  summary: string;
  frames: GuideFrame[];
  keepInMind: string[];
  sources: GuideSource[];
}

const OWL = "Purdue OWL";

const USC = "University of Southern California Libraries";

const GUIDES: GenreGuide[] = [
  {
    id: "argumentative-essay",
    label: "Argumentative essay",
    summary: "An essay that takes a position on a debatable topic and defends it with evidence, while dealing fairly with other views.",
    frames: [
      {
        heading: "Sections",
        ordered: true,
        parts: [
          {
            name: "Introduction",
            does: "Moves from the general topic to why it matters, then states a narrowed thesis.",
          },
          {
            name: "Body paragraphs",
            does: "Each takes one idea tied to the thesis, gives evidence for it, and explains how that evidence supports the claim. Transitions connect them.",
          },
          {
            name: "Opposing views",
            does: "One or two paragraphs take up other positions and show where they may be uninformed or out of date, without simply calling them wrong.",
          },
          {
            name: "Conclusion",
            does: "Returns to why the topic matters, reviews the main points, and revisits the thesis in light of the evidence. It adds no new information.",
          },
        ],
      },
      {
        heading: "Other ways to organize the argument",
        ordered: false,
        parts: [
          {
            name: "Toulmin",
            does: "Claim, grounds, warrant, backing, counterclaim, rebuttal.",
          },
          {
            name: "Rogerian",
            does: "Seeks common ground: the opposing view and where it is valid, then your position, the contexts where it holds, and its benefits.",
          },
          {
            name: "Classical",
            does: "Introduction, background, proposition, proof, refutation, conclusion.",
          },
        ],
      },
    ],
    keepInMind: [
      "The five-paragraph essay is one common version of this frame, not the only one. Longer and research-based essays run past it.",
      "Include evidence that cuts against your thesis. Leaving it out is treated as unethical.",
      "Watch for a thesis that is too broad and paragraphs that do not connect to it.",
    ],
    sources: [
      {
        title: "Argumentative Essays",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/general_writing/academic_writing/essay_writing/argumentative_essays.html",
      },
      {
        title: "Organizing Your Argument",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/general_writing/academic_writing/establishing_arguments/organizing_your_argument.html",
      },
    ],
  },
  {
    id: "research-proposal",
    label: "Research proposal",
    summary: "A plan for a study you have not yet done, written to show that the question is worth asking and that your approach can answer it.",
    frames: [
      {
        heading: "Sections",
        ordered: true,
        parts: [
          {
            name: "Introduction",
            does: "Two to four paragraphs on the central problem, the topic, the methods, and why the study matters. No abstract comes before it.",
          },
          {
            name: "Background and significance",
            does: "Sets out the scope and context of the problem and the reasons for studying it.",
          },
          {
            name: "Literature review",
            does: "Organized by theme, not source by source. It critiques earlier work and connects it to your study.",
          },
          {
            name: "Research design and methods",
            does: "A reasoned plan for the study, including likely barriers and how you will handle them.",
          },
          {
            name: "Preliminary suppositions and implications",
            does: "What the study is expected to contribute, and its limits.",
          },
          {
            name: "Conclusion",
            does: "One or two paragraphs on why the study matters and what it adds.",
          },
          { name: "Citations", does: "References or a bibliography, whichever your instructor prefers." },
        ],
      },
    ],
    keepInMind: [
      "The introduction should answer what you plan to do, why it is worth doing, and how you will do it.",
      "Keep to a few research questions and be specific about scope.",
      "Common problems are weak justification, a vague scope, and too much detail on minor issues.",
    ],
    sources: [
      {
        title: "Organizing Your Social Sciences Research Assignments: Writing a Research Proposal",
        publisher: USC,
        url: "https://libguides.usc.edu/writingguide/assignments/researchproposal",
      },
    ],
  },
  {
    id: "literary-analysis",
    label: "Literary analysis",
    summary: "An argument about what a text means or how it works, built from close reading. It is not a plot summary.",
    frames: [
      {
        heading: "How the argument is built",
        ordered: true,
        parts: [
          {
            name: "Close reading",
            does: "Mark passages and take notes as you read, and look for a pattern or problem that interests you.",
          },
          { name: "Question and answer", does: "Put that pattern as a question, then answer it." },
          {
            name: "Thesis",
            does: "Turn the answer into one specific, debatable claim that passes the “so what?” test.",
          },
          {
            name: "Evidence",
            does: "List more passages than you need, then keep the strongest ones that support the thesis.",
          },
          {
            name: "Claims in order",
            does: "Group the evidence into claims and pick an order that serves the argument, such as chronological or thematic.",
          },
          {
            name: "Interpretation",
            does: "Introduce each quotation and explain in your own words how it supports the claim.",
          },
        ],
      },
    ],
    keepInMind: [
      "Common pitfalls are retelling the plot, hunting for one “right answer,” and treating every reading as equally valid.",
      "Keep quotations to about a quarter of the paper or less.",
    ],
    sources: [
      {
        title: "Introduction: What Makes a Good Literature Paper?",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_literature/writing_about_literature/index.html",
      },
      {
        title: "Close Reading a Text and Avoiding Pitfalls",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_literature/writing_about_fiction/index.html",
      },
      {
        title: "Developing a Thesis",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_literature/writing_about_fiction/developing_a_thesis.html",
      },
      {
        title: "Pre-writing Activities and Drafting Your Essay",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_literature/writing_about_fiction/pre_writing.html",
      },
      {
        title: "Literature",
        publisher: "The Writing Center, University of North Carolina at Chapel Hill",
        url: "https://writingcenter.unc.edu/tips-and-tools/literature-fiction/",
      },
    ],
  },
  {
    id: "research-report",
    label: "Research paper / lab report",
    summary:
      "A research paper builds a claim or answers a question from sources. A lab report presents a study you carried out, in a fixed order of sections.",
    frames: [
      {
        heading: "Research paper: two common types",
        ordered: false,
        parts: [
          {
            name: "Argumentative",
            does: "The introduction states your position on a debatable topic, which is usually the thesis. The rest persuades the reader with evidence from sources.",
          },
          {
            name: "Analytical",
            does: "It starts from a research question with no position taken yet. The thesis often takes shape as you research and write.",
          },
        ],
      },
      {
        heading: "Lab or experimental report",
        ordered: true,
        parts: [
          {
            name: "Abstract",
            does: "About 100 words that stand on their own and follow the order of the report. Write it last.",
          },
          {
            name: "Introduction",
            does: "Moves from the broad problem, through earlier studies grouped by theme, to the gap and your hypotheses, and ends with a brief overview of the study.",
          },
          {
            name: "Method",
            does: "Covers participants, apparatus and materials, then the procedure in the order it happened.",
          },
          {
            name: "Results",
            does: "States each finding in plain language with the statistic that supports it, most important first.",
          },
          {
            name: "Discussion",
            does: "Interprets the results, answers each hypothesis, compares with earlier work, notes limitations briefly, and suggests future research.",
          },
          { name: "References", does: "Lists every source cited, in the required style." },
        ],
      },
    ],
    keepInMind: [
      "A report moves from general to specific and back to general.",
      "Engineering reports often add conclusions, recommendations, and appendices.",
      "Section rules vary, so check the format your instructor asks for.",
    ],
    sources: [
      {
        title: "Genre and the Research Paper",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/general_writing/common_writing_assignments/research_papers/genre_and_the_research_paper.html",
      },
      {
        title: "Writing the Experimental Report: Overview, Introductions, and Literature Reviews",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_the_social_sciences/writing_in_psychology_experimental_report_writing/experimental_reports_1.html",
      },
      {
        title: "Writing the Experimental Report: Methods, Results, and Discussion",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_the_social_sciences/writing_in_psychology_experimental_report_writing/experimental_reports_2.html",
      },
      {
        title: "Handbook on Report Formats: Sections of Reports",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/subject_specific_writing/writing_in_engineering/handbook_on_report_formats/report_sections.html",
      },
    ],
  },
  {
    id: "literature-review",
    label: "Literature review",
    summary: "An account of the published work on a topic that connects the sources to each other and to your research question.",
    frames: [
      {
        heading: "Sections",
        ordered: true,
        parts: [
          {
            name: "Introduction",
            does: "Introduces the topic and your thesis, and previews the main sources and themes. A stand-alone review also says how the sources were found and selected.",
          },
          {
            name: "Body",
            does: "Summarizes and synthesizes the sources, interprets them, and weighs their strengths and weaknesses, with clear transitions between paragraphs.",
          },
          {
            name: "Conclusion",
            does: "Sums up the key findings and why they matter, and ties them back to your research question.",
          },
        ],
      },
      {
        heading: "Ways to organize the body",
        ordered: false,
        parts: [
          { name: "Chronological", does: "Follows how the work on the topic developed over time." },
          { name: "Thematic", does: "Groups sources by the themes or issues they share." },
          { name: "Methodological", does: "Groups sources by how the research was done." },
          { name: "Theoretical", does: "Groups sources by the theories or models they use." },
        ],
      },
    ],
    keepInMind: [
      "Synthesis means showing how sources connect. A paragraph that cites only one source is usually just summary.",
      "Strong reviews often make a case for where your own work fits in the conversation.",
      "Conventions differ between the humanities and the sciences, so check your field.",
    ],
    sources: [
      {
        title: "Writing a Literature Review",
        publisher: OWL,
        url: "https://owl.purdue.edu/owl/research_and_citation/conducting_research/writing_a_literature_review.html",
      },
    ],
  },
  {
    id: "case-study",
    label: "Case study",
    summary:
      "A close study of one case, such as an event, person, place, or phenomenon, used to shed light on a wider research problem.",
    frames: [
      {
        heading: "Sections",
        ordered: true,
        parts: [
          {
            name: "Introduction",
            does: "Says what is being studied and how the case connects to the research problem, why it matters, what was already known, and what this study adds.",
          },
          { name: "Literature review", does: "Gives the background and shows why this case is relevant." },
          {
            name: "Method",
            does: "Explains why and how this case was chosen, so the choice does not look random.",
          },
          {
            name: "Discussion",
            does: "Restates the problem and main findings, explains what they mean, relates them to similar studies, weighs other explanations, and notes limitations and further research.",
          },
          {
            name: "Conclusion",
            does: "Restates the main argument and why it matters without repeating the discussion.",
          },
        ],
      },
    ],
    keepInMind: [
      "Do not generalize beyond what the evidence from one case supports.",
      "Say plainly what the case cannot show.",
    ],
    sources: [
      {
        title: "Organizing Your Social Sciences Research Assignments: Writing a Case Study",
        publisher: USC,
        url: "https://libguides.usc.edu/writingguide/assignments/casestudy",
      },
    ],
  },
];

/**
 * Short frameworks for common academic genres, in alphabetical order. Each guide paraphrases
 * the pages listed in its sources, so a change here should be checked against those pages.
 */
export const GENRE_GUIDES: GenreGuide[] = [...GUIDES].sort((a, b) => a.label.localeCompare(b.label));
