"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { FormatShelf } from "@/components/format-shelf";
import { MindMap } from "@/components/mind-map";
import { OutlineBoard } from "@/components/outline-board";
import { PaperEditor } from "@/components/paper-editor";
import { useProject } from "@/components/project-provider";
import { ReferPanel } from "@/components/refer-panel";
import { SourceShelf } from "@/components/source-shelf";
import { TopBar } from "@/components/top-bar";
import { TutorPanel } from "@/components/tutor-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { joinedDraft } from "@/lib/project-data";
import { STEP_META, type StepKey } from "@/lib/types";
import { appendParagraph, plainText } from "@/lib/rich-text";
import { cn } from "cn";

export type Desk =
  | { kind: "brainstorm" }
  | { kind: "research" }
  | { kind: "outline" }
  | { kind: "draft" }
  | { kind: "section"; sectionId: string }
  | { kind: "revise" }
  | { kind: "format" };

type PanelMode = "tutor" | "refer" | "both";
type SheetName = "tutor" | "refer" | "shelf" | null;

function subscribeWide(callback: () => void) {
const STEP_HREFS: Record<StepKey, string> = {
  brainstorm: "/workspace/brainstorm",
  research: "/workspace/research",
  outline: "/workspace/outline",
  draft: "/workspace/draft",
  revise: "/workspace/revise",
  format: "/workspace/format",
};

function LoopCue({ step }: { step: StepKey }) {
  const router = useRouter();
  const { project, update } = useProject();
  const cards = workflowCards(project.workflow);
  const loop = cleanLoop(cards, project.workflowLoop);
  const bounds = loopBounds(cards, loop);
  if (!loop || !bounds || !project.loopOpen) return null;
  const inside = cards.slice(bounds.start, bounds.end + 1).some((card) => card.step === step);
  if (!inside) return null;
  const start = cards[bounds.start];
  const end = cards[bounds.end];
  const atEnd = end.step === step;
  const finished = loop.times !== null && project.loopPass >= loop.times;
  return (
    <div className="mt-3 max-w-xl rounded-xl border border-border p-3 text-sm leading-6">
      <p>
        Loop from {STEP_META[start.step].label} to {STEP_META[end.step].label}.{" "}
        {loop.times === null
          ? "It repeats until you stop."
          : `Set for ${loop.times} ${loop.times === 1 ? "repeat" : "repeats"}. Completed ${Math.min(project.loopPass, loop.times)}.`}
      </p>
      {atEnd ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {finished ? (
            <Link href="/" className="text-sm underline underline-offset-4">
              The repeats are done. Back to the project.
            </Link>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                update((current) => ({ ...current, loopPass: current.loopPass + 1 }));
                router.push(STEP_HREFS[start.step]);
              }}
            >
              Repeat from {STEP_META[start.step].label}
            </Button>
          )}
          {loop.times === null ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                update((current) => ({ ...current, loopOpen: false }));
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
}

  const media = window.matchMedia("(min-width: 1100px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function Workspace({ desk }: { desk: Desk }) {
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia("(min-width: 1100px)").matches, () => true);
  const { project, update } = useProject();
  const [brainstormView, setBrainstormView] = useState<"document" | "map">("document");
  const [focus, setFocus] = useState<string>("whole");
  const [selection, setSelection] = useState("");
  const [quoteState, setQuoteState] = useState<{ key: string; phrase: string | null }>({ key: "", phrase: null });
  const [panel, setPanel] = useState<PanelMode>("tutor");
  const [sheet, setSheet] = useState<SheetName>(null);
  const [compare, setCompare] = useState(false);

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
          ? "Whole paper"
          : "";

  function draftText() {
    if (desk.kind === "brainstorm") {
      const map = project.mindNodes.map((node) => node.text.trim()).filter(Boolean).join("\n");
      return [project.brainstormDoc, map ? `Mind map:\n${map}` : ""].filter(Boolean).join("\n\n");
      return [plainText(project.brainstormDoc), map ? `Mind map:\n${map}` : ""].filter(Boolean).join("\n\n");
    }
    if (desk.kind === "research") return plainText(project.researchNotes);
      return [project.claim, ...project.sections.map((item) => item.title)].filter((item) => item.trim()).join("\n");
    }
    if (desk.kind === "section") return project.drafts[desk.sectionId] ?? "";
    if (desk.kind === "section") return plainText(project.drafts[desk.sectionId] ?? "");
    if (activeSectionId && activeSectionId !== "whole") return plainText(project.drafts[activeSectionId] ?? "");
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
    update((current) => ({ ...current, drafts: { ...current.drafts, [id]: value } }));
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
          onUseInDocument={(text) =>
            update((current) => ({
              ...current,
              brainstormDoc: current.brainstormDoc.trim() ? `${current.brainstormDoc.trim()}\n\n${text}` : text,
              brainstormDoc: appendParagraph(current.brainstormDoc, text),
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
          highlight={highlight}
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
          highlight={highlight}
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
          Add sections in Outlining. Each one opens as its own page here, and renaming a section keeps the page attached.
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
                    Open card
                  </Link>
                </div>
              <PaperEditor
                id={`draft-${item.id}`}
                label={item.title || "Section draft"}
                value={project.drafts[item.id] ?? ""}
                highlight={highlight}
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
        highlight={highlight}
        placeholder="Write this section in your own words."
        onSelect={setSelection}
        onChange={(value) => setSectionText(id, value)}
      />
    );
  };

  const snapshotKey = activeSectionId || step;
  const snapshot = project.snapshots[snapshotKey];
  const quoteKey = `${step}:${snapshotKey}`;
  const rememberedQuote = project.log.find(
    (entry) => entry.step === step && entry.sectionId === snapshotKey && entry.source !== "self",
  )?.quotedPhrase;
  const highlight = quoteState.key === quoteKey ? (quoteState.phrase ?? rememberedQuote ?? "") : (rememberedQuote ?? "");
  const onQuoted = (phrase: string) => setQuoteState({ key: quoteKey, phrase });

  const tutor = (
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
  const nextHref = nextStep ? STEP_HREFS[nextStep] : "/";
  const nextLabel = nextStep ? `Next: ${STEP_META[nextStep].label}` : "Project home";

    <TutorPanel
      step={step}
      sectionId={snapshotKey}
      sectionTitle={activeTitle || heading}
      draft={draft}
      selection={selection}
      onQuoted={onQuoted}
    />
  );
  const refer = <ReferPanel currentToken={token} />;
  const shelf = desk.kind === "research" ? <SourceShelf /> : desk.kind === "format" ? <FormatShelf text={draft} /> : null;

  return (
    <>
      <TopBar trail={heading} />
      <TopBar />
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-2">
            <Link href="/" aria-label="Project home" className="mt-1.5 grid size-10 shrink-0 place-items-center rounded-full border border-border">
              <ArrowLeft aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="serif text-4xl tracking-tight">{heading}</h1>
              <LoopCue step={step} />
              {desk.kind === "format" ? <p className="mt-1 text-sm">Style: {project.style}</p> : null}
            </div>
          </div>
          <Link href={nextHref} className={cn(buttonVariants({ size: "lg" }), "h-12 px-6 text-base")}>
            {nextLabel}
          </Link>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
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
                  <option value="whole">Whole paper</option>
                  {project.sections.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title || "Untitled section"}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            <Button type="button" size="sm" variant={panel === "tutor" ? "default" : "outline"} aria-pressed={panel === "tutor"} onClick={() => setPanel("tutor")}>
              Tutor
            </Button>
            <Button type="button" size="sm" variant={panel === "refer" ? "default" : "outline"} aria-pressed={panel === "refer"} onClick={() => setPanel("refer")}>
              Reference
            </Button>
            <Button type="button" size="sm" variant={panel === "both" ? "default" : "outline"} aria-pressed={panel === "both"} onClick={() => setPanel("both")}>
              Both
            </Button>
          </div>
        </div>

          <div className="mb-4 grid gap-3 rounded-2xl border border-border bg-card/70 p-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Revision pass">
              <Button type="button" size="sm" variant={project.revisionPass === "argument" ? "default" : "outline"} aria-pressed={project.revisionPass === "argument"} onClick={() => update((current) => ({ ...current, revisionPass: "argument" }))}>
                Argument and evidence
              </Button>
              <Button type="button" size="sm" variant={project.revisionPass === "sentences" ? "default" : "outline"} aria-pressed={project.revisionPass === "sentences"} onClick={() => update((current) => ({ ...current, revisionPass: "sentences" }))}>
                Sentences and mechanics
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {project.revisionPass === "argument"
                ? "This pass looks at the argument, the evidence, and the organization."
                : "This pass looks at sentence clarity, grammar, and mechanics."}
            </p>
            <label className="text-sm font-medium" htmlFor="instructor-feedback">
              Instructor feedback
            </label>
            <Textarea
              id="instructor-feedback"
              value={project.instructorFeedback}
              placeholder="Paste the comment you were given."
              onChange={(event) => update((current) => ({ ...current, instructorFeedback: event.target.value }))}
            />
            <label className="text-sm font-medium" htmlFor="revision-priority">
              Revision priority
            </label>
            <Textarea
              id="revision-priority"
              value={project.revisionPriority}
              placeholder="What are you trying to change in this pass?"
              onChange={(event) => update((current) => ({ ...current, revisionPriority: event.target.value }))}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={compare ? "default" : "outline"} aria-pressed={compare} onClick={() => setCompare((value) => !value)}>
                Compare before and after
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  update((current) => ({
                    ...current,
                    snapshots: {
                      ...current.snapshots,
                      [snapshotKey]: { before: draft, capturedAt: new Date().toISOString() },
                    },
                  }))
                }
              >
                Mark this version as before
              </Button>
            </div>
          </div>
        ) : null}

        <div className={`desk-grid ${hasShelf ? "with-shelf" : "no-shelf"}`}>
          <div className="paper-sheet min-w-0">
            {compare ? (
              <div className="mb-6 rounded-xl border border-border bg-background/60 p-3">
                <p className="kicker mb-2">Before</p>
                <div className="serif whitespace-pre-wrap text-base leading-7 text-muted-foreground">
                  {snapshot?.before || "No earlier version is marked yet. Use “Mark this version as before,” or ask the tutor."}
                </div>
                <p className="kicker mt-4">After</p>
                <p className="text-sm text-muted-foreground">The page below is the current version. Edits here write back to the draft card.</p>
              </div>
            ) : null}
            {editors()}
          </div>
          {wide && shelf ? <aside className="desk-side side-panel">{shelf}</aside> : null}
          {wide ? (
            <aside className="desk-side grid content-start gap-4">
              {panel !== "refer" ? <div className="side-panel">{tutor}</div> : null}
              {panel !== "tutor" ? <div className="side-panel">{refer}</div> : null}
            </aside>
          ) : null}
        </div>
      </main>
      {wide ? null : (
        <div className="mobile-desk">
          <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("tutor")}>
            Tutor
          </Button>
          <Button type="button" className="flex-1" variant="outline" onClick={() => setSheet("refer")}>
            Reference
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
            <SheetTitle>{sheet === "refer" ? "Reference" : sheet === "shelf" ? (desk.kind === "research" ? "Sources" : "Citations") : "Tutor"}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {sheet === "tutor" ? tutor : null}
            {sheet === "refer" ? refer : null}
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
