"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Field } from "@/components/field";
import { TopBar } from "@/components/top-bar";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emptyProject, projectWordCount, sampleProject } from "@/lib/project-data";
import { STEP_META, type StepKey } from "@/lib/types";
import { countWords, excerpt } from "@/lib/text";
import { moveToken, suggestedTokens } from "@/lib/workflow";

const STEP_HREFS: Record<StepKey, string> = {
  brainstorm: "/workspace/brainstorm",
  research: "/workspace/research",
  outline: "/workspace/outline",
  draft: "/workspace/draft",
  revise: "/workspace/revise",
  format: "/workspace/format",
};

function hasStarted(step: StepKey, project: ReturnType<typeof useProject>["project"]) {
  if (step === "brainstorm") return Boolean(project.brainstormDoc.trim() || project.mindNodes.length);
  if (step === "research") return Boolean(project.researchNotes.trim() || project.sources.length);
  if (step === "outline") return Boolean(project.claim.trim() || project.sections.length);
  if (step === "draft") return Object.values(project.drafts).some((text) => text.trim());
  if (step === "revise") return Boolean(project.instructorFeedback.trim() || project.revisionPriority.trim());
  return project.sources.length > 0;
}

export function WritingMap() {
  const { project, update, replace } = useProject();
  const [orderOpen, setOrderOpen] = useState(false);
  const [assignmentOpen, setAssignmentOpen] = useState(true);
  const [confirm, setConfirm] = useState<"sample" | "clear" | null>(null);
  const words = projectWordCount(project);
  const order = project.customOrder ?? suggestedTokens(project.sections);
  const started = words > 0 || project.sources.length > 0 || project.log.length > 0 || project.title.trim().length > 0;

  const grouped = project.customOrder === null;

  const cards = useMemo(() => {
    if (!grouped) return order;
    return ["brainstorm", "research", "outline", "draft", "revise", "format"];
  }, [grouped, order]);

  function tokenLabel(token: string) {
    if (token.startsWith("section:")) {
      const id = token.slice("section:".length);
      return project.sections.find((section) => section.id === id)?.title || "Draft section";
    }
    if (token === "draft") return "Rough draft";
    return STEP_META[token as StepKey]?.label ?? token;
  }

  function move(token: string, direction: -1 | 1) {
    const base = project.customOrder ?? suggestedTokens(project.sections);
    update((current) => ({ ...current, customOrder: moveToken(base, token, direction) }));
  }

  return (
    <>
      <TopBar />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)]">
          <div>
            <p className="kicker">One project, saved in this browser</p>
            <label htmlFor="project-title" className="serif mt-4 block text-4xl leading-[1.05] tracking-tight sm:text-5xl">
              What are you working on right now?
            </label>
            <Input
              id="project-title"
              value={project.title}
              placeholder="A seminar paper, a lab report, a close reading"
              aria-describedby="project-title-hint"
              className="serif mt-5 h-auto border-0 bg-transparent px-0 text-xl shadow-none focus-visible:ring-0 md:text-xl"
              onChange={(event) => update((current) => ({ ...current, title: event.target.value }))}
            />
            <p id="project-title-hint" className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Pick any step. Each one keeps its own page, and you can keep another page open beside it.
            </p>
            <p className="mt-6 text-sm text-muted-foreground">
              {words} / {project.wordGoal} words on the pages
            </p>
            <div className="mt-2 h-1 max-w-xs overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.min(100, Math.round((words / Math.max(project.wordGoal, 1)) * 100))}%` }}
              />
            </div>
          </div>

          <details
            className="rounded-2xl border border-border bg-card/80 p-4"
            open={assignmentOpen}
            onToggle={(event) => setAssignmentOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium">Assignment details</summary>
            <div className="mt-4 grid gap-4">
              <Field
                id="assignment-prompt"
                label="Assignment prompt"
                hint="The tutor reads this with the page you have open."
              >
                <Textarea
                  id="assignment-prompt"
                  value={project.assignmentPrompt}
                  aria-describedby="assignment-prompt-hint"
                  className="min-h-28 bg-background/60"
                  onChange={(event) => update((current) => ({ ...current, assignmentPrompt: event.target.value }))}
                />
              </Field>
              <Field id="research-question" label="Research question">
                <Textarea
                  id="research-question"
                  value={project.researchQuestion}
                  className="min-h-20 bg-background/60"
                  onChange={(event) => update((current) => ({ ...current, researchQuestion: event.target.value }))}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="word-goal" label="Word goal">
                  <Input
                    id="word-goal"
                    type="number"
                    min={100}
                    max={20000}
                    value={project.wordGoal}
                    onChange={(event) =>
                      update((current) => ({
                        ...current,
                        wordGoal: Math.min(20000, Math.max(100, Number(event.target.value) || 500)),
                      }))
                    }
                  />
                </Field>
                <Field id="citation-style" label="Citation style">
                  <select
                    id="citation-style"
                    className="field-select"
                    value={project.style}
                    onChange={(event) =>
                      update((current) => ({
                        ...current,
                        style: event.target.value as typeof current.style,
                      }))
                    }
                  >
                    <option value="MLA">MLA</option>
                    <option value="APA">APA</option>
                    <option value="Chicago">Chicago</option>
                  </select>
                </Field>
              </div>
            </div>
          </details>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((token, index) => {
            if (token === "draft" && grouped) {
              return (
                <section key="draft" className="map-card sm:col-span-2 xl:col-span-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="kicker">{STEP_META.draft.index}</p>
                      <h2 className="mt-2 text-3xl">
                        <Link href="/workspace/draft" className="hover:underline">
                          Rough draft
                        </Link>
                      </h2>
                      <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">{STEP_META.draft.blurb}</p>
                    </div>
                    <p className="kicker">{Object.values(project.drafts).reduce((sum, text) => sum + countWords(text), 0)} words</p>
                  </div>
                  {project.sections.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Add sections in Outlining. Each one gets its own draft page, and renaming it keeps that page.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {project.sections.map((section) => (
                        <Link key={section.id} href={`/workspace/draft/${section.id}`} className="section-chip">
                          <strong>{section.title || "Untitled section"}</strong>
                          <span className="text-xs text-muted-foreground">
                            {countWords(project.drafts[section.id] ?? "")} words
                            {project.drafts[section.id]?.trim()
                              ? ` · ${excerpt(project.drafts[section.id], 72)}`
                              : " · Empty page"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (token.startsWith("section:")) {
              const id = token.slice("section:".length);
              const section = project.sections.find((item) => item.id === id);
              if (!section) return null;
              return (
                <Link key={token} href={`/workspace/draft/${section.id}`} className="map-card">
                  <p className="kicker">{String(index + 1).padStart(2, "0")} · Draft section</p>
                  <h2 className="text-2xl">{section.title || "Untitled section"}</h2>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {excerpt(project.drafts[section.id] ?? "", 110) || "This page is still empty."}
                  </p>
                  <p className="kicker mt-auto">{countWords(project.drafts[section.id] ?? "")} words</p>
                </Link>
              );
            }

            const step = token as StepKey;
            const meta = STEP_META[step];
            if (!meta) return null;
            return (
              <Link key={token} href={STEP_HREFS[step]} className="map-card">
                <p className="kicker">{grouped ? meta.index : String(index + 1).padStart(2, "0")}</p>
                <h2 className="text-3xl">{meta.label}</h2>
                <p className="text-sm leading-6 text-muted-foreground">{meta.blurb}</p>
                <p className="kicker mt-auto">{hasStarted(step, project) ? "Started" : "Not started"}</p>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="text-sm underline-offset-4 hover:underline" onClick={() => setOrderOpen((open) => !open)}>
            {orderOpen ? "Hide workflow order" : "Adjust the order of these steps"}
          </button>
          <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setConfirm("sample")}>
            Open the sample essay
          </button>
          <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setConfirm("clear")}>
            Clear this project
          </button>
        </div>

        {orderOpen ? (
          <section className="mt-4 rounded-2xl border border-border bg-card/80 p-4" aria-labelledby="workflow-heading">
            <h2 id="workflow-heading" className="serif text-2xl">
              Your workflow
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              The suggested map stays as it is until you move a card. You can put outlining before research, or bring one draft section forward and leave the others where they are. The outline order for a reader is separate, and it stays linked to each draft page.
            </p>
            <ol className="mt-4 grid gap-2">
              {order.map((token, index) => (
                <li key={token} className="flex items-center gap-2 rounded-xl border border-border bg-background/70 px-3 py-2">
                  <span className="kicker w-8">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{tokenLabel(token)}</span>
                  <Button type="button" variant="outline" size="sm" aria-label={`Move ${tokenLabel(token)} up`} onClick={() => move(token, -1)} disabled={index === 0}>
                    Up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Move ${tokenLabel(token)} down`}
                    onClick={() => move(token, 1)}
                    disabled={index === order.length - 1}
                  >
                    Down
                  </Button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="mt-3 text-sm underline-offset-4 hover:underline"
              onClick={() => update((current) => ({ ...current, customOrder: null }))}
            >
              Use the suggested map
            </button>
          </section>
        ) : null}

        <p className="mt-10 max-w-2xl text-sm leading-6 text-muted-foreground">
          The tutor on this desk is built in, so your page stays on this device. After a Gemini key is added, asking the tutor sends the assignment, your notes, and the open page to Gemini. Nothing is saved on a server.
        </p>
      </main>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "clear" ? "Clear this project?" : "Open the sample essay?"}</DialogTitle>
            <DialogDescription>
              {confirm === "clear"
                ? "This removes the pages, sources, and AI use log stored in this browser."
                : started
                  ? "The sample replaces the project in this browser, including any pages you have started."
                  : "The sample is a short essay about print, manuscript culture, and a citation that does not yet match a source."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Keep writing
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (confirm === "clear") replace(emptyProject());
                if (confirm === "sample") replace(sampleProject());
                setConfirm(null);
              }}
            >
              {confirm === "clear" ? "Clear project" : "Load sample"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
