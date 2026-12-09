"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TopBar } from "@/components/top-bar";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buildDisclosure } from "@/lib/disclosure";
import { joinedDraft } from "@/lib/project-data";
import { plainText } from "@/lib/rich-text";
import { decidePoint, hasSuggestions, notePoint, proposalLabel } from "@/lib/suggestions";
import { STEP_META, STEPS, tutorSourceLabel, type Disposition, type LogEntry, type StepKey } from "@/lib/types";
import { createId, formatWhen } from "@/lib/text";

const CHOICES = [
  ["used", "Used"],
  ["adapted", "Adapted"],
  ["unused", "Didn’t use"],
] as const;

function textNow(entry: LogEntry, project: ReturnType<typeof useProject>["project"]) {
  if (entry.sectionId && entry.sectionId !== "whole" && typeof project.drafts[entry.sectionId] === "string") {
    return plainText(project.drafts[entry.sectionId]);
  }
  if (entry.step === "brainstorm") return plainText(project.brainstormDoc);
  if (entry.step === "research") return plainText(project.researchNotes);
  if (entry.step === "outline") return project.claim;
  return joinedDraft(project);
}

export function LogBook() {
  const { project, update } = useProject();
  const [filter, setFilter] = useState<StepKey | "all">("all");
  const [tool, setTool] = useState("");
  const [purpose, setPurpose] = useState("");
  const [changed, setChanged] = useState("");
  const [selfStep, setSelfStep] = useState<StepKey>("brainstorm");
  const [copied, setCopied] = useState("");
  const visible = project.log.filter((entry) => filter === "all" || entry.step === filter);
  const disclosure = useMemo(() => buildDisclosure(project, project.log), [project]);

  function patch(id: string, recipe: (entry: LogEntry) => LogEntry) {
    update((current) => ({
      ...current,
      log: current.log.map((entry) => (entry.id === id ? recipe(entry) : entry)),
    }));
  }

  async function copyDisclosure() {
    try {
      await navigator.clipboard.writeText(disclosure);
      setCopied("Copied.");
    } catch {
      setCopied("Select the preview and copy it from there.");
    }
  }

  function downloadDisclosure() {
    const blob = new Blob([disclosure], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "writable-ai-use-disclosure.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <TopBar />
      <main id="main" className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.8fr)] sm:px-6">
        <div>
          <div className="flex items-start gap-2">
            <Link href="/" aria-label="Project home" className="mt-1 grid size-10 shrink-0 place-items-center rounded-full border border-border">
              <ArrowLeft aria-hidden="true" />
            </Link>
            <div>
              <p className="kicker">Student view</p>
              <h1 className="serif mt-1 text-4xl tracking-tight">AI use log</h1>
            </div>
          </div>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            Successful tutor notes are saved here with the step, the time, what you asked or had on the page, and the response. After you revise, mark what you did with it. The detailed log stays on this page.
          </p>
          <label className="mt-4 block text-sm font-medium" htmlFor="log-filter">
            Show
          </label>
          <select id="log-filter" className="field-select mt-1 max-w-xs" value={filter} onChange={(event) => setFilter(event.target.value as StepKey | "all")}>
            <option value="all">Every step</option>
            {STEPS.map((step) => (
              <option key={step} value={step}>
                {STEP_META[step].label}
              </option>
            ))}
          </select>

          {visible.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">No notes yet. Ask the tutor from a writing page, or add a self-reported entry for a tool you used somewhere else.</p>
          ) : (
            <ol className="mt-6 grid gap-4">
              {visible.map((entry) => (
                <li key={entry.id} className="rounded-2xl border border-border bg-card/80 p-4">
                  <p className="kicker">
                    {tutorSourceLabel(entry.source)} · {STEP_META[entry.step].label}
                    {entry.sectionTitle && entry.sectionTitle !== STEP_META[entry.step].label ? ` · ${entry.sectionTitle}` : ""} · {formatWhen(entry.createdAt)}
                  </p>
                  <h2 className="serif mt-2 text-2xl">{entry.label || entry.tool || "Note"}</h2>
                  {entry.tool ? <p className="mt-1 text-sm">Tool: {entry.tool}</p> : null}
                  {entry.purpose ? <p className="mt-1 text-sm">Purpose: {entry.purpose}</p> : null}
                  {entry.studentRequest ? <p className="mt-2 text-sm leading-6">You asked: {entry.studentRequest}</p> : null}
                  {entry.draftExcerpt ? <p className="mt-2 text-sm leading-6 text-muted-foreground">Excerpt: {entry.draftExcerpt}</p> : null}
                  {entry.response ? <p className="mt-2 text-sm leading-6">{entry.response}</p> : null}
                  {entry.nextAction ? <p className="mt-2 text-sm leading-6">Next: {entry.nextAction}</p> : null}
                  {hasSuggestions(entry) ? (
                    // Each suggestion of the reply is decided on its own.
                    <ol className="tutor-points mt-3">
                      {(entry.points ?? []).map((point, index) => (
                        <li key={`${index}-${point.phrase}`} className="tutor-suggestion" data-decision={point.disposition}>
                          <div className="tutor-point">
                            <span className="tutor-point-n" aria-hidden="true">
                              {index + 1}
                            </span>
                            <span className="min-w-0">
                              {point.phrase ? <span className="tutor-point-quote">“{point.phrase}”</span> : null}
                              <span className={`block text-sm leading-6 ${point.phrase ? "mt-1" : ""}`}>{point.reason}</span>
                            </span>
                          </div>
                          {point.suggestion ? (
                            <div className="tutor-proposal">
                              <p className="kicker">{proposalLabel(point)}</p>
                              <p className="serif mt-1 text-base leading-7">{point.suggestion}</p>
                            </div>
                          ) : null}
                          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={`What you did with suggestion ${index + 1}`}>
                            {CHOICES.map(([value, label]) => (
                              <Button
                                key={value}
                                type="button"
                                size="sm"
                                variant={point.disposition === value ? "default" : "outline"}
                                aria-pressed={point.disposition === value}
                                // Words the tutor card put into the page are taken out there, not from this record.
                                disabled={point.applied === true}
                                onClick={() => patch(entry.id, (item) => decidePoint(item, index, value, textNow(item, project)))}
                              >
                                {label}
                              </Button>
                            ))}
                          </div>
                          {point.applied ? (
                            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                              Put into your page as the tutor worded it. To take it back out, use the tutor card on that page.
                            </p>
                          ) : null}
                          {point.disposition === "adapted" ? (
                            <>
                              <label className="mt-2 block text-sm" htmlFor={`note-${entry.id}-${index}`}>
                                What you changed
                              </label>
                              <Textarea
                                id={`note-${entry.id}-${index}`}
                                value={point.note ?? ""}
                                className="mt-1"
                                onChange={(event) =>
                                  patch(entry.id, (item) => notePoint(item, index, event.target.value, item.afterText || textNow(item, project)))
                                }
                              />
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="What you did with this note">
                      {CHOICES.map(([value, label]) => (
                        <Button
                          key={value}
                          type="button"
                          size="sm"
                          variant={entry.disposition === value ? "default" : "outline"}
                          aria-pressed={entry.disposition === value}
                          onClick={() =>
                            patch(entry.id, (item) => ({
                              ...item,
                              disposition: value as Disposition,
                              afterText: textNow(item, project),
                            }))
                          }
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  )}
                  {/* The note is for an entry the writer reported themselves, one marked adapted, or one that already has a note. */}
                  {entry.source === "self" || entry.changeNote || (!hasSuggestions(entry) && entry.disposition === "adapted") ? (
                    <>
                      <label className="mt-3 block text-sm" htmlFor={`note-${entry.id}`}>
                        {entry.source === "self" ? "What you changed, checked, or decided" : "What you changed"}
                      </label>
                      <Textarea
                        id={`note-${entry.id}`}
                        value={entry.changeNote}
                        className="mt-1"
                        onChange={(event) =>
                          patch(entry.id, (item) => ({
                            ...item,
                            changeNote: event.target.value,
                            afterText: item.afterText || textNow(item, project),
                          }))
                        }
                      />
                    </>
                  ) : null}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm">Before and after</summary>
                    <div className="mt-2 grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="kicker">Before</p>
                        <p className="serif mt-1 whitespace-pre-wrap text-sm leading-6">{entry.beforeText || "No earlier text was stored."}</p>
                      </div>
                      <div>
                        <p className="kicker">After</p>
                        <p className="serif mt-1 whitespace-pre-wrap text-sm leading-6">{entry.afterText || "Not linked yet. Mark Used, Adapted, or Didn’t use."}</p>
                      </div>
                    </div>
                  </details>
                  <fieldset className="mt-3 grid gap-1 text-sm">
                    <legend className="text-sm font-medium">Include in the disclosure</legend>
                    {(
                      [
                        ["included", "Include this entry"],
                        ["includeExcerpt", "Include what I asked and the excerpt"],
                        ["includeResponse", "Include the tutor response"],
                        ["includeNote", "Include my decision and note"],
                        ["includeRevision", "Include before and after"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2" htmlFor={`${entry.id}-${key}`}>
                        <input
                          id={`${entry.id}-${key}`}
                          type="checkbox"
                          checked={entry[key]}
                          onChange={(event) => patch(entry.id, (item) => ({ ...item, [key]: event.target.checked }))}
                        />
                        {label}
                      </label>
                    ))}
                  </fieldset>
                </li>
              ))}
            </ol>
          )}

          <section className="mt-8 rounded-2xl border border-border bg-card/80 p-4" aria-labelledby="self-report-heading">
            <h2 id="self-report-heading" className="serif text-2xl">
              Add a self-reported entry
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">For a tool you used outside this site. It is labeled Self-reported.</p>
            <form
              className="mt-4 grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!tool.trim() && !changed.trim()) return;
                const entry: LogEntry = {
                  id: createId("log"),
                  createdAt: new Date().toISOString(),
                  step: selfStep,
                  sectionId: "",
                  sectionTitle: "",
                  source: "self",
                  tool: tool.trim(),
                  purpose: purpose.trim(),
                  studentRequest: "",
                  draftExcerpt: "",
                  quotedPhrase: "",
                  response: "",
                  why: "",
                  nextAction: "",
                  label: "Self-reported",
                  ruling: "",
                  rulingAccepted: false,
                  rulingFunction: "",
                  rulingVerdict: null,
                  disposition: null,
                  changeNote: changed.trim(),
                  beforeText: "",
                  afterText: "",
                  included: true,
                  includeExcerpt: false,
                  includeResponse: false,
                  includeNote: true,
                  includeRevision: false,
                };
                update((current) => ({ ...current, log: [entry, ...current.log] }));
                setTool("");
                setPurpose("");
                setChanged("");
              }}
            >
              <label className="text-sm font-medium" htmlFor="self-tool">
                Tool
              </label>
              <Input id="self-tool" value={tool} onChange={(event) => setTool(event.target.value)} />
              <label className="text-sm font-medium" htmlFor="self-purpose">
                Purpose
              </label>
              <Input id="self-purpose" value={purpose} onChange={(event) => setPurpose(event.target.value)} />
              <label className="text-sm font-medium" htmlFor="self-step">
                Writing step
              </label>
              <select id="self-step" className="field-select" value={selfStep} onChange={(event) => setSelfStep(event.target.value as StepKey)}>
                {STEPS.map((step) => (
                  <option key={step} value={step}>
                    {STEP_META[step].label}
                  </option>
                ))}
              </select>
              <label className="text-sm font-medium" htmlFor="self-changed">
                What you used or changed
              </label>
              <Textarea id="self-changed" value={changed} onChange={(event) => setChanged(event.target.value)} />
              <Button type="submit">Save self-reported entry</Button>
            </form>
          </section>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="disclosure-heading">
            <h2 id="disclosure-heading" className="serif text-2xl">
              Disclosure preview
            </h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Choose which entries and excerpts to include, then copy the text. This is the version you can hand in. The detailed log stays here.
            </p>
            <pre className="mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl bg-background p-3 font-sans text-sm leading-6">{disclosure}</pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" onClick={() => void copyDisclosure()}>
                Copy disclosure
              </Button>
              <Button type="button" variant="outline" onClick={downloadDisclosure}>
                Download .txt
              </Button>
            </div>
            {copied ? (
              <p className="mt-2 text-sm" role="status">
                {copied}
              </p>
            ) : null}
          </section>
        </aside>
      </main>
    </>
  );
}
