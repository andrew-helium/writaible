"use client";

import { useState } from "react";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { UseLog } from "@/components/use-log";
import { findCitations, matchingSource, missingFields } from "@/lib/citations";
import type { TutorFeedback } from "@/lib/offline-tutor";
import { HELP_CHIPS, type Disposition, type LogEntry, type StepKey, type TutorFunctionId } from "@/lib/types";
import { plainText } from "@/lib/rich-text";
import { createId, excerpt } from "@/lib/text";
import { showOffloadingWarning } from "@/lib/tutor-allowance";
import { writerNotesFrom } from "@/lib/writer-guidance";

type TutorOk = {
  ok: true;
  source: "gemini" | "offline";
  notice: string;
  feedback: TutorFeedback;
};

function feedbackFrom(entry: LogEntry | undefined): TutorFeedback | null {
  if (!entry) return null;
  return {
    label: entry.label,
    quotedPhrase: entry.quotedPhrase,
    points: entry.points ?? [],
    feedback: entry.response,
    why: entry.why,
    nextAction: entry.nextAction,
    ruling: entry.ruling,
    rulingAccepted: entry.rulingAccepted,
    rulingFunction: entry.rulingFunction,
  };
}

export function TutorPanel({
  step,
  sectionId,
  sectionTitle,
  draft,
  selection,
  marksHidden,
  activePoint,
  onShowPoint,
  onHideMarks,
  onReply,
}: {
  step: StepKey;
  sectionId: string;
  sectionTitle: string;
  draft: string;
  selection: string;
  /** Whether the writer has hidden this reply's highlights in the page. */
  marksHidden: boolean;
  /** The place the writer last asked to see, if any. */
  activePoint: number | null;
  onShowPoint: (index: number) => void;
  onHideMarks: (hidden: boolean) => void;
  /** Called when a new reply arrives. */
  onReply: () => void;
}) {
  const { project, update } = useProject();
  const targetKey = `${step}:${sectionId}`;
  const latest = project.log.find((entry) => entry.step === step && entry.sectionId === sectionId && entry.source !== "self");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [request, setRequest] = useState("");
  const [helpKind, setHelpKind] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [feedback, setFeedback] = useState<TutorFeedback | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  if (loadedKey !== targetKey) {
    setLoadedKey(targetKey);
    setFeedback(feedbackFrom(latest));
    setActiveId(latest?.id ?? null);
    setNote(latest?.changeNote ?? "");
    setNotice("");
    setError("");
    setRequest("");
    setHelpKind("");
  }

  async function ask(lift: TutorFunctionId | "" = "") {
    setPending(true);
    setError("");
    const citations = findCitations(draft);
    const unmatched = citations
      .filter((citation) => !matchingSource(citation, project.sources, project.citationLinks))
      .map((citation) => citation.raw);
    const missingNotes = project.sources
      .map((source) => {
        const gaps = missingFields(source, project.style);
        if (gaps.length === 0) return "";
        return `${source.authors || "Unknown author"}, ${source.title || "untitled"}: missing ${gaps.map((gap) => gap.label).join(", ")}`;
      })
      .filter(Boolean);
    const payload = {
      step,
      helpKind,
      studentRequest: request,
      selection,
      assignmentPrompt: project.assignmentPrompt,
      researchQuestion: project.researchQuestion,
      writingFor: project.writingFor,
      helpOn: project.helpOn,
      claim: project.claim,
      sourceNotes: plainText(project.researchNotes),
      sources: project.sources.map((source) => ({
        title: source.title,
        authors: source.authors,
        year: source.year,
        abstract: source.abstract,
        notes: source.notes,
        kind: source.kind,
      })),
      draft,
      outline: project.sections.map((section) => section.title),
      style: project.style,
      revisionPriority: project.revisionPriority,
      sectionTitle,
      unmatchedCitations: unmatched,
      missingCitationNotes: missingNotes,
      allowed: project.tutorAllowance,
      bypass: lift && !(project.tutorBypass ?? []).includes(lift) ? [...(project.tutorBypass ?? []), lift] : (project.tutorBypass ?? []),
      writerNotes: writerNotesFrom(project.log),
    };
    try {
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as TutorOk | { ok: false; error?: string };
      if (!response.ok || !body.ok) {
        setError(("error" in body && body.error) || "The tutor didn’t respond. Your draft is unchanged.");
        return;
      }
      const entry: LogEntry = {
        id: createId("log"),
        createdAt: new Date().toISOString(),
        step,
        sectionId,
        sectionTitle,
        source: body.source,
        tool: body.source === "gemini" ? "Gemini" : "WritAIble on-device prompt",
        purpose: request.trim() || HELP_CHIPS[step].find((chip) => chip.id === helpKind)?.label || "Feedback on the open page",
        studentRequest: request.trim(),
        draftExcerpt: excerpt(selection.trim() || draft, 400),
        quotedPhrase: body.feedback.quotedPhrase,
        points: body.feedback.points ?? [],
        response: body.feedback.feedback,
        why: body.feedback.why,
        nextAction: body.feedback.nextAction,
        label: body.feedback.label,
        ruling: body.feedback.ruling ?? "",
        rulingAccepted: body.feedback.rulingAccepted === true,
        rulingFunction: body.feedback.rulingFunction ?? "",
        rulingVerdict: null,
        disposition: null,
        changeNote: "",
        beforeText: draft,
        afterText: "",
        included: true,
        includeExcerpt: true,
        includeResponse: true,
        includeNote: true,
        includeRevision: true,
      };
      update((item) => ({
        ...item,
        log: [entry, ...item.log].slice(0, 300),
        snapshots: item.snapshots[sectionId || step]
          ? item.snapshots
          : {
              ...item.snapshots,
              [sectionId || step]: { before: draft, capturedAt: entry.createdAt },
            },
      }));
      setFeedback(body.feedback);
      setActiveId(entry.id);
      setNote("");
      setNotice(body.notice);
      onReply();
    } catch {
      setError("The tutor didn’t respond. Your draft is unchanged.");
    } finally {
      setPending(false);
    }
  }

  /**
   * The writer's answer to "See the answer anyway?" on a reply the tutor held back. Yes lifts the
   * restriction and asks again. It is saved as the verdict "false" (the reason did not hold), and
   * No as "true".
   */
  function judge(seeAnyway: boolean) {
    if (!activeId || !feedback?.rulingFunction) return;
    const verdict = seeAnyway ? "false" : "true";
    const lift = seeAnyway ? feedback.rulingFunction : "";
    update((current) => ({
      ...current,
      tutorBypass:
        lift && !(current.tutorBypass ?? []).includes(lift)
          ? [...(current.tutorBypass ?? []), lift]
          : (current.tutorBypass ?? []),
      log: current.log.map((entry) => (entry.id === activeId ? { ...entry, rulingVerdict: verdict } : entry)),
    }));
    if (lift) void ask(lift);
  }

  function mark(disposition: Disposition) {
    if (!activeId) return;
    update((current) => ({
      ...current,
      log: current.log.map((entry) =>
        entry.id === activeId ? { ...entry, disposition, afterText: draft, changeNote: note } : entry,
      ),
    }));
  }

  const active = project.log.find((entry) => entry.id === activeId);
  const points = feedback?.points ?? [];
  // The tutor held this one back because of the functions in Settings.
  const unanswered = Boolean(feedback?.ruling) && !feedback?.rulingAccepted;

  return (
    <section aria-labelledby="tutor-heading">
      <h2 id="tutor-heading" className="serif text-2xl">
        Tutor
      </h2>
      <p className="mt-1 text-xs leading-6 text-muted-foreground">
        {showOffloadingWarning(project.tutorAllowance)
          ? "Settings decides which kinds of help it may generate."
          : "It can look at wording. Claims, structure, and reasoning stay with you."}
        {selection.trim() ? ` Selected: “${excerpt(selection, 80)}”` : " Select a sentence if you want it to start there."}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {HELP_CHIPS[step].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`rounded-full border px-2.5 py-1 text-xs ${helpKind === chip.id ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
            aria-pressed={helpKind === chip.id}
            onClick={() => {
              setHelpKind(chip.id);
              setRequest(chip.request);
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-medium" htmlFor="tutor-request">
        What do you want help with?
      </label>
      <Textarea
        id="tutor-request"
        value={request}
        className="mt-1.5 min-h-20"
        onChange={(event) => setRequest(event.target.value)}
      />
      <Button type="button" className="mt-3 w-full" disabled={pending} onClick={() => void ask()}>
        {pending ? "Reading the page…" : "Ask the tutor"}
      </Button>
      {error ? (
        <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3" role="alert">
          <p className="text-sm">{error}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void ask()}>
            Try again
          </Button>
        </div>
      ) : null}
      {feedback ? (
        <article className="feedback-card mt-3" aria-live="polite">
          {/* Replies saved before the title changed said "Not this help". */}
          <p className="kicker">{unanswered && feedback.label === "Not this help" ? "Your question" : feedback.label}</p>
          {feedback.quotedPhrase && points.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">Looking at “{feedback.quotedPhrase}”</p>
          ) : null}
          {feedback.feedback !== feedback.ruling ? <p className="mt-2 text-sm leading-6">{feedback.feedback}</p> : null}
          {points.length > 0 ? (
            <div className="mt-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="kicker">Places to look</p>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline underline-offset-4"
                  aria-pressed={marksHidden}
                  onClick={() => onHideMarks(!marksHidden)}
                >
                  {marksHidden ? "Show highlights" : "Hide highlights"}
                </button>
              </div>
              <ol className="tutor-points">
                {points.map((point, index) => {
                  const present = draft.includes(point.phrase);
                  const body = (
                    <>
                      <span className="tutor-point-n" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="tutor-point-quote">“{point.phrase}”</span>
                        <span className="mt-1 block text-sm leading-6">{point.reason}</span>
                        {present ? null : (
                          <span className="mt-1 block text-xs text-muted-foreground">You have changed this wording since.</span>
                        )}
                      </span>
                    </>
                  );
                  return (
                    <li key={`${index}-${point.phrase}`}>
                      {present && !marksHidden ? (
                        <button
                          type="button"
                          className="tutor-point"
                          aria-current={activePoint === index ? "true" : undefined}
                          onClick={() => onShowPoint(index)}
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="tutor-point is-still">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Each place is highlighted with its number in the page. Choose one to jump to it.
              </p>
            </div>
          ) : null}
          {feedback.nextAction ? <p className="mt-2 text-sm leading-6">Next: {feedback.nextAction}</p> : null}
          {feedback.why && feedback.why !== feedback.ruling ? (
            <div className="why-block mt-3">
              <p className="text-sm font-medium">Why?</p>
              <p className="mt-1 text-sm leading-6">{feedback.why}</p>
            </div>
          ) : null}
          {feedback.ruling ? (
            // Closed unless the tutor refused, when this is the whole answer.
            <details key={activeId ?? "reply"} className="allow-block mt-3" open={feedback.rulingAccepted ? undefined : true}>
              <summary className="cursor-pointer text-sm font-medium">Am I allowed to answer this?</summary>
              <p className="mt-2 text-sm leading-6">{feedback.ruling}</p>
              {unanswered ? (
                <>
                  <p className="mt-3 text-xs font-medium">See the answer anyway?</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={active?.rulingVerdict === "false" ? "default" : "outline"}
                      aria-pressed={active?.rulingVerdict === "false"}
                      disabled={pending}
                      onClick={() => judge(true)}
                    >
                      Yes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={active?.rulingVerdict === "true" ? "default" : "outline"}
                      aria-pressed={active?.rulingVerdict === "true"}
                      disabled={pending}
                      onClick={() => judge(false)}
                    >
                      No
                    </Button>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Yes lifts this restriction for the project, and the tutor answers.
                  </p>
                </>
              ) : null}
            </details>
          ) : null}
          {unanswered ? null : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => mark("used")}>
                  Used
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => mark("adapted")}>
                  Adapt
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => mark("unused")}>
                  Didn’t use
                </Button>
              </div>
              <label className="mt-3 block text-xs" htmlFor="tutor-note">
                What you changed, checked, or decided
              </label>
              <Textarea
                id="tutor-note"
                value={note}
                className="mt-1 min-h-16"
                onChange={(event) => {
                  const value = event.target.value;
                  setNote(value);
                  if (!activeId) return;
                  update((current) => ({
                    ...current,
                    log: current.log.map((entry) => (entry.id === activeId ? { ...entry, changeNote: value, afterText: draft } : entry)),
                  }));
                }}
              />
              {active?.disposition ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Marked {active.disposition === "unused" ? "didn’t use" : active.disposition}. You can change this in the full AI use log.
                </p>
              ) : null}
            </>
          )}
          {notice ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{notice}</p> : null}
        </article>
      ) : null}
      <UseLog variant="card" className="mt-5 border-t border-border pt-4" />
    </section>
  );
}
