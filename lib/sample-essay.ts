import { createId } from "@/lib/project-data";
import type { Project, SourceRecord } from "@/lib/types";

function source(fields: Partial<SourceRecord> & Pick<SourceRecord, "id" | "kind" | "title" | "authors">): SourceRecord {
  return {
    origin: "manual",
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
    ...fields,
  };
}

/**
 * A filled-in project for trying the tutor: a first-year student's argument that their high school
 * should start later. Every step has something in it, and the draft is written with the problems a
 * tutor should be able to find. They are listed here so a reply can be checked against them.
 *
 * - Introduction: a stock opening line, and a thesis that announces a topic instead of a claim.
 * - Why teens are tired: all summary, with no sentence of the writer's own. "(AAP, 2014)" does not
 *   match the saved source, which is filed under the organization's full name.
 * - What happened when schools changed: "proves" and "every school" outrun two studies, and one
 *   district's crash figure is applied to the writer's own town.
 * - The bus and sports problem: the other side is dismissed instead of answered, and
 *   "(Delgado, 2025)" is a student council survey that was never saved as a source.
 * - Conclusion: brings in new evidence and ends on a vague line.
 * - Throughout: their/there, affect/effect, "alot", run-on sentences, and a comma splice.
 * - Sources: the RAND report has no year.
 *
 * The four sources are real publications, described only as far as their main findings.
 */
export function sampleEssayProject(): Project {
  return {
    version: 1,
    id: createId("project"),
    title: "Sample: Should school start later?",
    writingFor:
      "A 900–1,100 word argumentative essay for my first-year writing seminar. I am arguing that my old high school should move its start time from 7:30 to 8:30.",
    helpOn:
      "Making my evidence actually support my claim, and answering the people who worry about buses and sports without brushing them off.",
    // All four kinds of help are on so the tutor answers on every step. Turn some off in Settings to see it decline.
    tutorAllowance: { surface: true, structural: true, idea: true, reasoning: true },
    tutorBypass: [],
    assignmentPrompt:
      "Write a 900–1,100 word argument about a policy at a school you have attended. Take a clear position, support it with at least three credible sources, and respond fairly to the strongest objection. Your reader is a school board member who has not made up their mind. Use APA style.",
    researchQuestion:
      "Would starting the school day an hour later help students at my high school enough to be worth the cost to buses, sports, and family schedules?",
    style: "APA",
    wordGoal: 1000,
    customOrder: null,
    workflow: null,
    workflowRepeats: [{ id: "repeat_sample", startId: "step_draft", endId: "step_revise", times: 2, pass: 0, open: true }],
    brainstormDoc: [
      "Things I remember from senior year: first period was 7:30 and half the class had their heads down. I drove to school and almost fell asleep at a red light once. My little brother is a freshman there now and gets up at 5:50 for the bus.",
      "Ideas so far: teens can't just go to bed earlier (is that actually true or an excuse?). Grades. Car accidents. Mental health. Attendance and being late. The district says buses are the problem because the same buses do the elementary routes after. Coaches say practice would end in the dark. Some parents need older kids home to watch younger ones.",
      "What I really want to say is that the schedule was built around buses and not around students. I don't know yet if that is fair to the district.",
    ].join("\n\n"),
    mindNodes: [
      { id: "node_center", text: "Should school start at 8:30?", x: 300, y: 200, parentId: null },
      { id: "node_sleep", text: "Teen body clocks run late", x: 60, y: 40, parentId: "node_center" },
      { id: "node_results", text: "What happened in schools that switched", x: 540, y: 40, parentId: "node_center" },
      { id: "node_costs", text: "Buses, sports, family schedules", x: 60, y: 370, parentId: "node_center" },
      { id: "node_safety", text: "Drowsy driving", x: 540, y: 370, parentId: "node_center" },
    ],
    mindLinks: [{ id: "link_sleep_safety", from: "node_sleep", to: "node_safety" }],
    researchNotes: [
      "AAP statement: recommends that middle and high schools start at 8:30 or later. Says teens need about 8.5 to 9.5 hours of sleep and that their sleep cycle shifts later at puberty, so an early bell cuts sleep short.",
      "Seattle study (Dunster): the district moved the high school start from 7:50 to 8:45. Students wore wrist monitors. They slept a median of 34 minutes more. Grades in the science classes that were studied went up 4.5%. Attendance and lateness got better at one of the two schools. Only two schools, and they compared different groups of students in different years.",
      "Minnesota report (Wahlstrom): more than 9,000 students in eight high schools in three states. Schools that started at 8:30 or later had more students getting eight hours. Attendance and grades improved in several schools. In one Wyoming district, crashes with teen drivers went down 70% after the start moved to 8:55.",
      "RAND report: estimates that an 8:30 start nationwide would add about $83 billion to the economy over ten years. I still need the year for this one.",
      "Missing: I have nothing yet on what it cost any district to change its bus routes. That is the board's main objection.",
    ].join("\n\n"),
    sources: [
      source({
        id: "src_aap",
        kind: "journal",
        title: "School Start Times for Adolescents",
        authors: "American Academy of Pediatrics",
        year: "2014",
        container: "Pediatrics",
        volume: "134",
        issue: "3",
        pages: "642–649",
        doi: "10.1542/peds.2014-1697",
        abstract:
          "Policy statement recommending that middle and high schools start at 8:30 a.m. or later so that adolescents can get enough sleep.",
        notes: "My main source for why teens are tired. It is a recommendation, not a study of one school.",
      }),
      source({
        id: "src_dunster",
        kind: "journal",
        title: "Sleepmore in Seattle: Later School Start Times Are Associated With More Sleep and Better Performance in High School Students",
        authors:
          "Dunster, Gideon P.; de la Iglesia, Luciano; Ben-Hamo, Miriam; Nave, Claire; Fleischer, Jason G.; Panda, Satchidananda; de la Iglesia, Horacio O.",
        year: "2018",
        container: "Science Advances",
        volume: "4",
        issue: "12",
        pages: "eaau6200",
        doi: "10.1126/sciadv.aau6200",
        abstract:
          "After Seattle moved its high school start time from 7:50 to 8:45, students in two schools slept a median of 34 minutes longer, and grades in the classes studied rose 4.5%.",
        notes: "Best evidence I have. The title says associated with. Two schools only.",
      }),
      source({
        id: "src_wahlstrom",
        kind: "report",
        title: "Examining the Impact of Later High School Start Times on the Health and Academic Performance of High School Students: A Multi-Site Study",
        authors: "Wahlstrom, Kyla; Dretzke, Beverly; Gordon, Molly; Peterson, Kristin; Edwards, Katherine; Gdula, Julie",
        year: "2014",
        publisher: "Center for Applied Research and Educational Improvement, University of Minnesota",
        abstract:
          "A study of more than 9,000 students in eight high schools in three states that moved to later start times, looking at sleep, attendance, grades, and car crashes.",
        notes: "The 70% crash number is from one district in Wyoming. Other districts in the report had smaller changes.",
      }),
      source({
        id: "src_hafner",
        kind: "report",
        title: "Later School Start Times in the U.S.: An Economic Analysis",
        authors: "Hafner, Marco; Stepanek, Martin; Troxel, Wendy M.",
        publisher: "RAND Corporation",
        abstract: "Estimates the economic effect of moving school start times to 8:30 a.m. across the United States.",
        notes: "Need the year before I cite it. Not sure this belongs in the essay at all.",
      }),
    ],
    claim:
      "My high school should start at 8:30 because later start times help students sleep more and do better, and the bus problem can be solved.",
    sections: [
      { id: "sec_intro", title: "Introduction", note: "Hook, then my position. Keep it short." },
      { id: "sec_sleep", title: "Why teens are tired", note: "AAP statement. Body clocks, not laziness." },
      { id: "sec_results", title: "What happened when schools changed", note: "Seattle and the Minnesota report." },
      { id: "sec_objection", title: "The bus and sports problem", note: "The board's main worry. Be fair to it." },
      { id: "sec_conclusion", title: "Conclusion", note: "" },
    ],
    drafts: {
      sec_intro:
        "Since the beginning of time, teenagers have been tired. At my high school the first bell rang at 7:30 and alot of students were basically asleep until third period. Many studies have looked at this topic. This essay will talk about school start times and why they are important.",
      sec_sleep:
        "The American Academy of Pediatrics says that middle and high schools should start at 8:30 or later (AAP, 2014). They say that teenagers need between 8.5 and 9.5 hours of sleep a night. They also say that during puberty the sleep cycle shifts later, so teenagers get tired later at night and wake up later in the morning. The statement says that early start times are one reason students do not get enough sleep.",
      sec_results: [
        "When Seattle moved it's high school start time from 7:50 to 8:45, students slept a median of 34 minutes more each night and there grades went up 4.5% (Dunster et al., 2018). This proves that later start times cause better grades in every school.",
        "Another study looked at more than 9,000 students in eight high schools, in one district car crashes with teen drivers dropped 70% after the start time changed (Wahlstrom et al., 2014). If my town made the same change we would see 70% fewer crashes too, which would effect hundreds of families and it would also mean students are more awake in class and teachers would not have to repeat things and everyone would be less stressed.",
      ].join("\n\n"),
      sec_objection:
        "Some people say that a later start is impossible because of buses and sports. The district uses the same buses for the high school and the elementary schools, so moving one bell moves them all. Coaches say practices would run into the evening. But these are just excuses, people who say this care more about convenience then about students. A survey by our student council found that most students want a later start (Delgado, 2025). The schedule should be made for students and not for buses.",
      sec_conclusion:
        "In conclusion, there are many reasons why school should start later. One report even found that later start times would add $83 billion to the economy over ten years (Hafner et al., 2017). Sleep is very important for teenagers in today's society. Hopefully the school board will think about this issue and do the right thing.",
    },
    revisionPriority: "Make each body paragraph say what the evidence means for my school, not only what the study found.",
    revisionPass: "argument",
    snapshots: {},
    citationLinks: [],
    archivedDrafts: [],
    log: [],
    updatedAt: new Date().toISOString(),
  };
}
