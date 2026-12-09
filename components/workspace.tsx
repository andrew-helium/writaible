"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { History, Plus, Save, X } from "lucide-react";
import { EditHistory } from "@/components/edit-history";
import { ExportDialog } from "@/components/export-dialog";
import { DeskWorkspace, useDeskLayout, type DeskCardSpec } from "@/components/desk-workspace";
import { FormatShelf } from "@/components/format-shelf";
import { MindMap } from "@/components/mind-map";
import { OutlineBoard } from "@/components/outline-board";
import { PaperEditor } from "@/components/paper-editor";
import { useProject } from "@/components/project-provider";
import { ReferPanel } from "@/components/refer-panel";
import { SourceShelf } from "@/components/source-shelf";
import { STEP_HREFS, StepRail } from "@/components/step-rail";
import { TopBar } from "@/components/top-bar";
import { TutorPanel } from "@/components/tutor-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { joinedDraft } from "@/lib/project-data";
import { STEP_META, type StepKey, type WorkflowRepeat } from "@/lib/types";
import { appendPicture, plainText } from "@/lib/rich-text";
import { COMPANION_CARD, REFERENCE_LIMIT, addReference, isCardShown, referenceCard, referenceId, removeReference, setReferenceToken, showCard, type CardId } from "@/lib/desk-layout";
import { CompanionTracker } from "@/components/companion-store";
import { WritingCompanion } from "@/components/writing-companion";
import { projectWordCount } from "@/lib/project-data";
import { nextReference, referenceSources, resolveReference } from "@/lib/reference";
import { autoVersion, hasUnsavedChanges, saveVersion } from "@/lib/revisions";
import { pointAnchor } from "@/lib/suggestions";
import { createId, formatWhen } from "@/lib/text";
import { cleanRepeats, repeatBounds, workflowCards } from "@/lib/workflow";
import { cn } from "cn";

export type Desk =
  | { kind: "brainstorm" }
  | { kind: "research" }
  | { kind: "outline" }
  | { kind: "draft" }
  | { kind: "section"; sectionId: string }
  | { kind: "revise" }
  | { kind: "format" };

type SheetName = "tutor" | "refer" | "shelf" | "companion" | null;

function RepeatCue({ step }: { step: StepKey }) {
  const router = useRouter();
  const { project, update } = useProject();
  const cards = workflowCards(project.workflow);
  const repeats = cleanRepeats(cards, project.workflowRepeats);
  const change = (id: string, patch: Partial<WorkflowRepeat>) =>
    update((current) => ({
      ...current,
      workflowRepeats: current.workflowRepeats.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  const cues = repeats.map((repeat) => {
    const bounds = repeatBounds(cards, repeat);
    if (!bounds || !repeat.open) return null;
    if (!cards.slice(bounds.start, bounds.end + 1).some((card) => card.step === step)) return null;
    const start = cards[bounds.start];
    const end = cards[bounds.end];
    const atEnd = end.step === step;
    const finished = repeat.times !== null && repeat.pass >= repeat.times;
    const span =
      bounds.start === bounds.end
        ? STEP_META[start.step].label
        : `${STEP_META[start.step].label} to ${STEP_META[end.step].label}`;
    return (
      <div key={repeat.id} className="mt-3 max-w-xl rounded-xl border border-border p-3 text-sm leading-6">
        <p>
          Repeating {span}.{" "}
          {repeat.times === null
            ? "It repeats until you stop."
            : `Set for ${repeat.times} ${repeat.times === 1 ? "repeat" : "repeats"}. Completed ${Math.min(repeat.pass, repeat.times)}.`}
        </p>
        {finished ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <p>The repeats are done.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => change(repeat.id, { pass: 0 })}>
              Reset repeats
            </Button>
            <Link href="/" className="underline underline-offset-4">
              Back to the project
            </Link>
          </div>
        ) : atEnd ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                change(repeat.id, { pass: repeat.pass + 1 });
                router.push(STEP_HREFS[start.step]);
              }}
            >
              Repeat from {STEP_META[start.step].label}
            </Button>
            {repeat.times === null ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  change(repeat.id, { open: false });
                  router.push("/");
                }}
              >
                Stop
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  });
  return <>{cues}</>;
}

// From this width up the workspace is cards the writer arranges. Below it, panels open as sheets.
const WIDE = "(min-width: 820px)";

function subscribeWide(callback: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function Workspace({ desk }: { desk: Desk }) {
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
  const { project, update } = useProject();
  const [brainstormView, setBrainstormView] = useState<"document" | "map">("document");
  const [focus, setFocus] = useState<string>("whole");
  const [selection, setSelection] = useState("");
  // Set when the writer hides or shows the tutor's highlights for the open page.
  const [marksHidden, setMarksHidden] = useState<{ key: string; hidden: boolean }>({ key: "", hidden: false });
  const [focusState, setFocusState] = useState<{ key: string; index: number; tick: number } | null>(null);
  const { layout, setLayout, resetLayout } = useDeskLayout();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [sheetToken, setSheetToken] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const section = desk.kind === "section" ? project.sections.find((item) => item.id === desk.sectionId) : undefined;
  const missingSection = desk.kind === "section" && !section;

  const step: StepKey =
    desk.kind === "section" ? "draft" : desk.kind === "draft" ? "draft" : desk.kind;
  const activeSectionId =
    desk.kind === "section"
      ? desk.sectionId
      : desk.kind === "draft" || desk.kind === "revise" || desk.kind === "format"
        ? focus === "whole"
          ? "whole"
          : focus
        : "";
  const activeTitle =
    desk.kind === "section"
      ? section?.title || "Draft section"
      : activeSectionId && activeSectionId !== "whole"
        ? project.sections.find((item) => item.id === activeSectionId)?.title || "Section"
        : desk.kind === "revise" || desk.kind === "format" || desk.kind === "draft"
          ? "All sections"
          : "";

  function draftText() {
    if (desk.kind === "brainstorm") {
      const map = project.mindNodes.map((node) => node.text.trim()).filter(Boolean).join("\n");
      return [plainText(project.brainstormDoc), map ? `Mind map:\n${map}` : ""].filter(Boolean).join("\n\n");
    }
    if (desk.kind === "research") return plainText(project.researchNotes);
    if (desk.kind === "outline") {
      return [project.claim, ...project.sections.map((item) => item.title)].filter((item) => item.trim()).join("\n");
    }
    if (desk.kind === "section") return plainText(project.drafts[desk.sectionId] ?? "");
    if (activeSectionId && activeSectionId !== "whole") return plainText(project.drafts[activeSectionId] ?? "");
    return joinedDraft(project);
  }

  const draft = draftText();
  const hasShelf = desk.kind === "research" || desk.kind === "format";
  const token =
    desk.kind === "section" ? `section:${desk.sectionId}` : desk.kind === "draft" ? "draft" : desk.kind;

  const heading =
    desk.kind === "section"
      ? section?.title || "Missing section"
      : desk.kind === "draft"
        ? "Rough draft"
        : STEP_META[desk.kind].label;

  function setSectionText(id: string, value: string) {
    // While revising, the draft as it was is kept in the edit history every so often, before the edit lands.
    const revising = desk.kind === "revise";
    const versionId = createId("rev");
    const at = new Date().toISOString();
    update((current) => {
      if ((current.drafts[id] ?? "") === value) return current;
      const base = revising ? autoVersion(current, at, versionId) : current;
      return { ...base, drafts: { ...base.drafts, [id]: value } };
    });
  }

  const editors = () => {
    if (missingSection) {
      return (
        <p className="text-sm leading-6">
          That section is no longer on the outline.{" "}
          <Link className="underline" href="/workspace/outline">
            Return to outlining
          </Link>
          .
        </p>
      );
    }
    if (desk.kind === "brainstorm" && brainstormView === "map") {
      return (
        <MindMap
          onUsePicture={(src, alt, width, height) =>
            update((current) => ({
              ...current,
              brainstormDoc: appendPicture(current.brainstormDoc, src, alt, width, height),
            }))
          }
        />
      );
    }
    if (desk.kind === "brainstorm") {
      return (
        <PaperEditor
          id="brainstorm-doc"
          label="Brainstorm document"
          value={project.brainstormDoc}
          highlights={highlights}
          numbered={numbered}
          focusPoint={focusPoint}
          placeholder="What caught your attention in the assignment?"
          onSelect={setSelection}
          onChange={(value) => update((current) => ({ ...current, brainstormDoc: value }))}
        />
      );
    }
    if (desk.kind === "research") {
      return (
        <PaperEditor
          id="research-notes"
          label="Research notes"
          value={project.researchNotes}
          highlights={highlights}
          numbered={numbered}
          focusPoint={focusPoint}
          placeholder="What did each source study, what did it find, and what can it not tell you?"
          onSelect={setSelection}
          onChange={(value) => update((current) => ({ ...current, researchNotes: value }))}
        />
      );
    }
    if (desk.kind === "outline") return <OutlineBoard />;
    if (desk.kind === "draft" && project.sections.length === 0) {
      return (
        <p className="text-sm leading-6 text-muted-foreground">
          Add sections in Outline. Each one opens as its own page here, and renaming a section keeps the page attached.
        </p>
      );
    }
    const showAll = (desk.kind === "revise" || desk.kind === "format" || desk.kind === "draft") && focus === "whole";
    if (showAll) {
      return (
        <div className="grid gap-8">
            {project.sections.map((item) => (
              <section key={item.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="serif text-2xl">{item.title}</h2>
                  <Link className="kicker" href={`/workspace/draft/${item.id}`}>
                    Open this section
                  </Link>
                </div>
                {item.note.trim() ? <p className="section-note mb-3">{item.note}</p> : null}
              <PaperEditor
                id={`draft-${item.id}`}
                label={item.title || "Section draft"}
                value={project.drafts[item.id] ?? ""}
                highlights={highlights}
          numbered={numbered}
          focusPoint={focusPoint}
                compact
                placeholder="Write this section. The other sections keep their own pages."
                onSelect={setSelection}
                onChange={(value) => setSectionText(item.id, value)}
              />
            </section>
          ))}
        </div>
      );
    }
    const id = desk.kind === "section" ? desk.sectionId : activeSectionId;
    return (
      <PaperEditor
        id={`draft-${id}`}
        label={activeTitle || "Draft"}
        value={project.drafts[id] ?? ""}
        highlights={highlights}
          numbered={numbered}
          focusPoint={focusPoint}
        placeholder="Write this section in your own words."
        onSelect={setSelection}
        onChange={(value) => setSectionText(id, value)}
      />
    );
  };

  const snapshotKey = activeSectionId || step;
  const quoteKey = `${step}:${snapshotKey}`;
  // The page shows what the tutor's latest reply for it pointed at: a numbered mark for each place
  // it gave a reason for, or the one phrase it quoted.
  const lastReply = project.log.find(
    (entry) => entry.step === step && entry.sectionId === snapshotKey && entry.source !== "self",
  );
  const replyPoints = lastReply?.points ?? [];
  const numbered = replyPoints.length > 0;
  const marksKey = `${quoteKey}:${lastReply?.id ?? ""}`;
  const hidden = marksHidden.key === marksKey && marksHidden.hidden;
  const highlights = hidden
    ? []
    : numbered
      ? replyPoints.map(pointAnchor)
      : lastReply?.quotedPhrase
        ? [lastReply.quotedPhrase]
        : [];
  const focusPoint = !hidden && focusState && focusState.key === quoteKey ? focusState : null;
  const showPoint = (index: number) =>
    setFocusState((current) => ({ key: quoteKey, index, tick: (current?.tick ?? 0) + 1 }));
  const setHidden = (value: boolean) => setMarksHidden({ key: marksKey, hidden: value });

  const cards = workflowCards(project.workflow);
  const here = cards.findIndex((card) => card.step === step);
  let nextStep: StepKey | null = null;
  if (here >= 0) {
    for (let index = here + 1; index < cards.length; index += 1) {
      if (cards[index].step !== step) {
        nextStep = cards[index].step;
        break;
      }
    }
  }
  // The last step has no step after it, so its Next button offers the finished piece to take away.
  const lastStep = here >= 0 && !nextStep;
  const nextHref = nextStep ? STEP_HREFS[nextStep] : "/";
  const nextLabel = nextStep ? `Next: ${STEP_META[nextStep].label}` : "Project home";

  const tutor = (
    <TutorPanel
      step={step}
      sectionId={snapshotKey}
      sectionTitle={activeTitle || heading}
      draft={draft}
      selection={selection}
      marksHidden={hidden}
      activePoint={focusPoint?.index ?? null}
      onShowPoint={showPoint}
      onHideMarks={setHidden}
      onReply={() => setFocusState(null)}
    />
  );
  // Below the width where cards can be arranged, one reference opens as a sheet and keeps its own choice.
  const refer = <ReferPanel currentToken={token} token={sheetToken} onToken={setSheetToken} heading />;
  const sources = referenceSources(project);
  // A reference card set to the page that is open has nothing to add on this step, so it is left out here.
  const references = layout.refs.flatMap((ref) => {
    const source = resolveReference(ref.token, sources, token);
    return source ? [{ ...ref, card: referenceCard(ref.id), source }] : [];
  });
  const newReference = layout.refs.length < REFERENCE_LIMIT ? nextReference(sources, token, references.map((ref) => ref.source.token)) : null;
  const shelf = desk.kind === "research" ? <SourceShelf /> : desk.kind === "format" ? <FormatShelf text={draft} /> : null;

  const shelfTitle = desk.kind === "research" ? "Sources" : "Citations";
  const paper = (
<>{editors()}</>
  );
  // The companion picks up its pace while the open page is changing.
  const companion = <WritingCompanion activity={draft.length} />;
  const deskCards: DeskCardSpec[] = [
    { id: "paper", title: "Page", closable: false, body: paper },
    ...references.map((ref) => ({
      id: ref.card,
      title: `Reference: ${ref.source.label}`,
      closable: true,
      body: (
        <ReferPanel
          currentToken={token}
          token={ref.source.token}
          onToken={(next) => setLayout(setReferenceToken(layout, ref.id, next))}
        />
      ),
    })),
    { id: "tutor", title: "Tutor", closable: true, body: tutor },
    { id: COMPANION_CARD, title: "Writing Companion", closable: true, body: companion },
    ...(shelf ? [{ id: "shelf" as const, title: shelfTitle, closable: true, body: shelf }] : []),
  ];
  // The tutor and the shelf close and reopen. A reference card is removed, and a new one can be added.
  const setCardShown = (id: CardId, show: boolean) => {
    const reference = referenceId(id);
    setLayout(reference !== null && !show ? removeReference(layout, reference) : showCard(layout, id, show));
  };
  // The buttons that add and close cards, in the order they are offered: references, tutor, companion.
  const toggles = deskCards.filter((card) => card.closable);
  const cardToggle = (card: DeskCardSpec) =>
    !isCardShown(layout, card.id) ? (
      <Button key={card.id} type="button" size="sm" variant="outline" onClick={() => setCardShown(card.id, true)}>
        <Plus aria-hidden="true" />
        {card.title}
      </Button>
    ) : (
      <span key={card.id} className="card-chip">
        {card.title}
        <button type="button" aria-label={`Close ${card.title}`} title="Close" onClick={() => setCardShown(card.id, false)}>
          <X aria-hidden="true" />
        </button>
      </span>
    );
  const words = projectWordCount(project);

  return (
    <>
      <TopBar />
      <div className="md:flex">
      <StepRail current={step} />
      <CompanionTracker projectId={project.id} words={words} />
      <main id="main" className={cn("w-full min-w-0 py-6", wide ? "px-3 lg:px-4" : "mx-auto max-w-6xl px-4 sm:px-6")}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-2">
            <div className="min-w-0">
              <h1 className="serif text-4xl tracking-tight">{heading}</h1>
              <RepeatCue step={step} />
              {desk.kind === "section" && section?.note.trim() ? <p className="section-note max-w-xl">{section.note}</p> : null}
              {desk.kind === "format" ? <p className="mt-1 text-sm">Style: {project.style}</p> : null}
            </div>
          </div>
          {lastStep ? (
            <>
              <Button type="button" size="lg" className="h-12 px-6 text-base" onClick={() => setExportOpen(true)}>
                Next: Export
              </Button>
              <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
            </>
          ) : (
            <Link href={nextHref} className={cn(buttonVariants({ size: "lg" }), "h-12 px-6 text-base")}>
              {nextLabel}
            </Link>
          )}
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {desk.kind === "brainstorm" ? (
              <>
                <Button type="button" size="sm" variant={brainstormView === "document" ? "default" : "outline"} aria-pressed={brainstormView === "document"} onClick={() => setBrainstormView("document")}>
                  Document
                </Button>
                <Button type="button" size="sm" variant={brainstormView === "map" ? "default" : "outline"} aria-pressed={brainstormView === "map"} onClick={() => setBrainstormView("map")}>
                  Mind map
                </Button>
              </>
            ) : null}
            {desk.kind === "draft" || desk.kind === "revise" || desk.kind === "format" ? (
              <>
                <label className="sr-only" htmlFor="section-focus">
                  Section to open
                </label>
                <select
                  id="section-focus"
                  className="field-select w-auto"
                  value={project.sections.some((item) => item.id === focus) || focus === "whole" ? focus : "whole"}
                  onChange={(event) => setFocus(event.target.value)}
                >
                  <option value="whole">All sections</option>
                  {project.sections.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title || "Untitled section"}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            {wide ? toggles.filter((card) => referenceId(card.id) !== null).map(cardToggle) : null}
            {wide ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!newReference}
                title={newReference ? undefined : `Up to ${REFERENCE_LIMIT} references can be open`}
                onClick={() => newReference && setLayout(addReference(layout, createId("ref").replace(/[^\w-]/g, ""), newReference.token))}
              >
                <Plus aria-hidden="true" />
                Reference
              </Button>
            ) : null}
            {wide ? toggles.filter((card) => referenceId(card.id) === null).map(cardToggle) : null}
            {wide ? (
              <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={resetLayout}>
                Reset layout
              </button>
            ) : null}
          </div>
        </div>

        {desk.kind === "revise" ? (
          <div className="mb-4 grid gap-3 rounded-2xl border border-border bg-card/70 p-4">
            <label className="text-sm font-medium" htmlFor="revision-priority">
              Revision priority
            </label>
            <Textarea
              id="revision-priority"
              value={project.revisionPriority}
              placeholder="What are you trying to change in this pass?"
              onChange={(event) => update((current) => ({ ...current, revisionPriority: event.target.value }))}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>
                <History aria-hidden="true" />
                Edit history
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={project.sections.length === 0 || !hasUnsavedChanges(project)}
                onClick={() => {
                  const versionId = createId("rev");
                  const at = new Date().toISOString();
                  update((current) => saveVersion(current, "saved", at, versionId));
                }}
              >
                <Save aria-hidden="true" />
                Save this version
              </Button>
            </div>
            <p className="text-xs text-muted-foreground" role="status">
              {project.revisions.length === 0
                ? "No versions yet. Saving one keeps your draft, with the revision priority above as its note."
                : `${project.revisions.length} ${project.revisions.length === 1 ? "version" : "versions"} in the history. ${
                    hasUnsavedChanges(project) ? "Your draft has changed since the last one" : "Your draft matches the last one"
                  }, kept ${formatWhen(project.revisions[0].savedAt)}.`}
            </p>
            <EditHistory open={historyOpen} onOpenChange={setHistoryOpen} />
          </div>
        ) : null}

        {wide ? (
          <DeskWorkspace cards={deskCards} layout={layout} onLayout={setLayout} onClose={(id) => setCardShown(id, false)} />
        ) : (
          <div className="paper-sheet min-w-0">{paper}</div>
        )}
      </main>
      </div>
      {wide ? null : (
        <div className="mobile-desk">
          <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("refer")}>
            Reference
          </Button>
          <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("tutor")}>
            Tutor
          </Button>
          <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("companion")}>
            Companion
          </Button>
          {hasShelf ? (
            <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("shelf")}>
              {desk.kind === "research" ? "Sources" : "Citations"}
            </Button>
          ) : null}
        </div>
      )}
      {wide ? null : (
      <Sheet open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
        <SheetContent side="bottom" className="flex !h-[min(85dvh,720px)] !max-h-[85dvh] flex-col overflow-hidden sm:!max-w-none">
          <SheetHeader className="sr-only">
            <SheetTitle>
              {sheet === "refer"
                ? "Reference"
                : sheet === "shelf"
                  ? desk.kind === "research"
                    ? "Sources"
                    : "Citations"
                  : sheet === "companion"
                    ? "Writing Companion"
                    : "Tutor"}
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {sheet === "tutor" ? tutor : null}
            {sheet === "refer" ? refer : null}
            {sheet === "companion" ? companion : null}
            {sheet === "shelf" ? shelf : null}
          </div>
          <div className="border-t border-border p-3">
            <SheetClose render={<Button type="button" variant="outline" className="w-full" />}>Close</SheetClose>
          </div>
        </SheetContent>
      </Sheet>
      )}
    </>
  );
}
