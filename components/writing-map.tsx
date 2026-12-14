"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { TopBar } from "@/components/top-bar";
import { UseLog } from "@/components/use-log";
import { WorkflowDialog } from "@/components/workflow-editor";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { STEP_META, WRITING_PROCESS_SOURCE, type StepKey } from "@/lib/types";
import { plainText } from "@/lib/rich-text";
import { cleanRepeats, repeatMarks, workflowCards } from "@/lib/workflow";

const STEP_HREFS: Record<StepKey, string> = {
  brainstorm: "/workspace/brainstorm",
  research: "/workspace/research",
  outline: "/workspace/outline",
  draft: "/workspace/draft",
  revise: "/workspace/revise",
  format: "/workspace/format",
};

const ANSWER_LIMIT = 280;
const CONTEXT_NUDGE = "Please give a brief answer to provide context.";

function answersReady(writingFor: string, helpOn: string) {
  return Boolean(writingFor.trim() && helpOn.trim());
}

function hasStarted(step: StepKey, project: ReturnType<typeof useProject>["project"]) {
  if (step === "brainstorm") return Boolean(plainText(project.brainstormDoc).trim() || project.mindNodes.length);
  if (step === "research") return Boolean(plainText(project.researchNotes).trim() || project.sources.length);
  if (step === "outline") return Boolean(project.claim.trim() || project.sections.length);
  if (step === "draft") return Object.values(project.drafts).some((text) => plainText(text).trim());
  if (step === "revise") return Boolean(project.revisionPriority.trim());
  return project.sources.length > 0;
}

export function WritingMap() {
  const { project, update } = useProject();
  const ready = answersReady(project.writingFor, project.helpOn);
  const [trackedId, setTrackedId] = useState(project.id);
  const [prompt, setPrompt] = useState<"questions" | "steps" | null>(ready ? null : "questions");
  const [nudge, setNudge] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const writingRef = useRef<HTMLTextAreaElement>(null);
  const helpRef = useRef<HTMLTextAreaElement>(null);
  const cards = workflowCards(project.workflow);
  const repeats = cleanRepeats(cards, project.workflowRepeats);
  const marks = repeatMarks(cards, repeats);
  const repeatTag = (index: number) => (marks[index] === 0 ? null : repeats.length > 1 ? `Repeat ${marks[index]}` : "Repeat");

  if (project.id !== trackedId) {
    setTrackedId(project.id);
    setPrompt(ready ? null : "questions");
    setNudge(false);
  }

  function setAnswer(key: "writingFor" | "helpOn", value: string) {
    const next = value.slice(0, ANSWER_LIMIT);
    const writingFor = key === "writingFor" ? next : project.writingFor;
    const helpOn = key === "helpOn" ? next : project.helpOn;
    if (answersReady(writingFor, helpOn)) setNudge(false);
    update((current) => ({
      ...current,
      [key]: next,
      title:
        key === "writingFor" && (!current.title.trim() || current.title === current.writingFor) ? next : current.title,
    }));
  }

  function continueToSteps() {
    if (!project.writingFor.trim()) {
      setNudge(true);
      writingRef.current?.focus();
      return;
    }
    if (!project.helpOn.trim()) {
      setNudge(true);
      helpRef.current?.focus();
      return;
    }
    setNudge(false);
    setPrompt("steps");
  }

  function viewProjects() {
    setNudge(false);
    setPrompt(null);
    window.dispatchEvent(new Event("writable-open-projects"));
  }

  return (
    <>
      <TopBar />
      <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="max-w-xl py-8">
          <p className="serif text-4xl leading-tight tracking-tight">
            Start with a little{" "}
            {/* The word itself opens the two questions. */}
            <button type="button" className="context-link" onClick={() => setPrompt("questions")}>
              context
              <span className="sr-only">: {ready ? "edit your answers to the two questions" : "answer the two questions"}</span>
            </button>
            .
          </p>
          {ready ? (
            <div className="mt-8">
              <h2 className="serif text-2xl leading-tight">What are you writing for?</h2>
              <p className="mt-2 text-sm leading-6">{project.writingFor}</p>
              <h2 className="serif mt-6 text-2xl leading-tight">What would you like help on?</h2>
              <p className="mt-2 text-sm leading-6">{project.helpOn}</p>
              <p className="mt-6 text-sm leading-6 text-muted-foreground">
                These answers help tailor our writing tutor to your needs.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setPrompt("questions")}>
                  Edit answers
                </Button>
              </div>
              <div className="mt-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="serif text-3xl leading-tight">Where are you in the process?</h2>
                  <Button type="button" variant="outline" aria-haspopup="dialog" onClick={() => setCustomizing(true)}>
                    Customize workflow
                  </Button>
                </div>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Choose any step. Each one keeps its own page.
                  {repeats.length > 1
                    ? " The marked steps repeat. Steps with the same number repeat together."
                    : repeats.length === 1
                      ? repeats[0].times === null
                        ? " The marked steps repeat until you stop."
                        : ` The marked steps repeat ${repeats[0].times} ${repeats[0].times === 1 ? "time" : "times"}.`
                      : ""}
                </p>
                <div className="mt-4 border-t border-border">
                  {cards.map((card, index) => {
                    const meta = STEP_META[card.step];
                    return (
                      <Link key={card.id} href={STEP_HREFS[card.step]} className="step-choice">
                        <span className="kicker pt-1">{String(index + 1).padStart(2, "0")}</span>
                        <span className="min-w-0">
                          <span className="serif block text-xl leading-tight">{meta.label}</span>
                          <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                            {card.note || meta.blurb}
                          </span>
                        </span>
                        <span className="kicker pt-1">{repeatTag(index) ?? (hasStarted(card.step, project) ? "Started" : "Open")}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
              <UseLog variant="home" className="mt-10" />
            </div>
          ) : null}
        </div>

        <Dialog open={prompt === "questions"} onOpenChange={(open) => !open && setPrompt(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="serif pr-8 text-3xl leading-tight font-normal">
                <label htmlFor="writing-for">What are you writing for?</label>
              </DialogTitle>
            </DialogHeader>
            <Textarea
              id="writing-for"
              ref={writingRef}
              value={project.writingFor}
              rows={2}
              maxLength={ANSWER_LIMIT}
              autoFocus
              placeholder="A first-year seminar essay on how a city remembers a flood"
              aria-describedby={nudge ? "intake-hint intake-nudge" : "intake-hint"}
              aria-invalid={nudge && !project.writingFor.trim()}
              className="prompt-answer field-sizing-fixed"
              onChange={(event) => setAnswer("writingFor", event.target.value)}
            />
            <label htmlFor="help-on" className="serif text-3xl leading-tight">
              What would you like help on?
            </label>
            <Textarea
              id="help-on"
              ref={helpRef}
              value={project.helpOn}
              rows={2}
              maxLength={ANSWER_LIMIT}
              placeholder="Turning a broad topic into a question I can actually research"
              aria-describedby={nudge ? "intake-hint intake-nudge" : "intake-hint"}
              aria-invalid={nudge && !project.helpOn.trim()}
              className="prompt-answer field-sizing-fixed"
              onChange={(event) => setAnswer("helpOn", event.target.value)}
            />
            <p id="intake-hint" className="text-sm leading-6 text-muted-foreground">
              These answers help tailor our writing tutor to your needs.
            </p>
            {nudge ? (
              <p id="intake-nudge" className="text-sm leading-6 text-muted-foreground" role="status">
                {CONTEXT_NUDGE}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={viewProjects}>
                View projects
              </Button>
              <Button type="button" onClick={continueToSteps}>
                Continue
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={prompt === "steps"} onOpenChange={(open) => !open && setPrompt(ready ? null : "questions")}>
          <DialogContent className="step-dialog sm:max-w-2xl">
            <DialogHeader className="shrink-0">
              <DialogTitle className="serif text-3xl leading-tight font-normal">Where are you in the process?</DialogTitle>
              <DialogDescription>Choose the step you are on. Each one keeps its own page.</DialogDescription>
            </DialogHeader>
            <div className="step-dialog-list border-t border-border">
              {cards.map((card, index) => {
                const meta = STEP_META[card.step];
                return (
                  <Link key={card.id} href={STEP_HREFS[card.step]} className="step-choice">
                    <span className="kicker pt-1">{String(index + 1).padStart(2, "0")}</span>
                    <span className="serif min-w-0 text-xl leading-tight">{meta.label}</span>
                    <span className="kicker pt-1">{repeatTag(index) ?? (hasStarted(card.step, project) ? "Started" : "Open")}</span>
                  </Link>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>

        {/* The step descriptions it credits are not on the page until the two questions are answered. */}
        {ready ? (
          <footer className="mt-12 max-w-2xl text-sm leading-6 text-muted-foreground">
            <p>
              Step descriptions are adapted from the Purdue Online Writing Lab’s account of brainstorming, outlining, drafting, revising, editing, and polishing.
            </p>
            <p className="mt-2">
              {WRITING_PROCESS_SOURCE.authors}. “{WRITING_PROCESS_SOURCE.title}.” <cite>{WRITING_PROCESS_SOURCE.site}</cite>, {WRITING_PROCESS_SOURCE.institution},{" "}
              <a href={WRITING_PROCESS_SOURCE.url} className="underline underline-offset-4">
                {WRITING_PROCESS_SOURCE.url.replace("https://", "")}
              </a>
              . Accessed {WRITING_PROCESS_SOURCE.accessed}.
            </p>
          </footer>
        ) : null}
      </main>
      <WorkflowDialog open={customizing} onOpenChange={setCustomizing} />
    </>
  );
}
