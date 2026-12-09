"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";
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
import { plainText } from "@/lib/rich-text";
import { createId, countWords } from "@/lib/text";
import { trackPointer } from "@/lib/pointer";
import { SECTION_NOTE_LIMIT, moveSection, moveSectionTo } from "@/lib/workflow";

export function OutlineBoard() {
  const { project, update } = useProject();
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const pending = project.sections.find((section) => section.id === pendingDelete);
  const list = useRef<HTMLOListElement>(null);
  // While a section is dragged: which one, and the place in the list it would be dropped before.
  const [drag, setDrag] = useState<{ id: string; slot: number } | null>(null);
  const [moved, setMoved] = useState("");

  function startDrag(event: ReactPointerEvent, id: string) {
    const element = list.current;
    if (!element || event.button !== 0) return;
    const from = project.sections.findIndex((item) => item.id === id);
    let slot = from;
    let moving = false;
    trackPointer(
      event,
      "grabbing",
      (dx, dy, at) => {
        if (!moving && Math.hypot(dx, dy) < 5) return;
        moving = true;
        const items = [...element.querySelectorAll<HTMLElement>(":scope > li")];
        slot = items.length;
        for (let index = 0; index < items.length; index += 1) {
          const rect = items[index].getBoundingClientRect();
          if (at.clientY < rect.top + rect.height / 2) {
            slot = index;
            break;
          }
        }
        setDrag({ id, slot });
      },
      () => {
        setDrag(null);
        // Dropping just above or just below its own place leaves the section where it was.
        if (!moving || slot === from || slot === from + 1) return;
        const to = slot > from ? slot - 1 : slot;
        update((current) => ({ ...current, sections: moveSectionTo(current.sections, id, to) }));
        setMoved(`Moved to place ${to + 1} of ${project.sections.length}.`);
      },
    );
  }

  function moveWithKeys(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const from = project.sections.findIndex((item) => item.id === id);
    const to = from + (event.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= project.sections.length) return;
    update((current) => ({ ...current, sections: moveSection(current.sections, id, event.key === "ArrowUp" ? -1 : 1) }));
    setMoved(`Moved to place ${to + 1} of ${project.sections.length}.`);
    const handle = event.currentTarget;
    window.requestAnimationFrame(() => handle.focus());
  }

  function dropMark(index: number) {
    if (!drag) return undefined;
    const from = project.sections.findIndex((item) => item.id === drag.id);
    if (drag.slot === from || drag.slot === from + 1) return undefined;
    if (drag.slot === index) return "before";
    if (drag.slot === project.sections.length && index === project.sections.length - 1) return "after";
    return undefined;
  }

  function remove(id: string) {
    const section = project.sections.find((item) => item.id === id);
    if (!section) return;
    update((current) => {
      const text = current.drafts[id] ?? "";
      const drafts = { ...current.drafts };
      delete drafts[id];
      return {
        ...current,
        sections: current.sections.filter((item) => item.id !== id),
        drafts,
        archivedDrafts: text.trim()
          ? [
              {
                id,
                title: section.title,
                text,
                archivedAt: new Date().toISOString(),
              },
              ...current.archivedDrafts,
            ]
          : current.archivedDrafts,
      };
    });
    setPendingDelete(null);
  }

  return (
    <div>
      <label htmlFor="working-claim" className="kicker">
        Working question or claim
      </label>
      <Textarea
        id="working-claim"
        value={project.claim}
        placeholder="A sentence a reader could disagree with."
        className="serif mt-2 min-h-24 border-0 bg-transparent px-0 text-2xl shadow-none md:text-2xl"
        onChange={(event) => update((current) => ({ ...current, claim: event.target.value }))}
      />
      {project.sections.length > 1 ? (
        <p className="mt-6 text-sm leading-6 text-muted-foreground">Drag a section by its handle to change the order.</p>
      ) : null}
      <ol ref={list} className="outline-list mt-3 grid gap-3" aria-label="Outline sections">
        {project.sections.map((section, index) => (
          <li
            key={section.id}
            className="outline-item"
            data-dragging={drag?.id === section.id ? "true" : undefined}
            data-drop={dropMark(index)}
          >
            <div className="flex items-start gap-3">
              <button
                type="button"
                className="outline-handle"
                aria-label={`Move ${section.title || "section"}, place ${index + 1} of ${project.sections.length}. Drag it, or use the up and down arrow keys.`}
                title="Drag to reorder"
                onPointerDown={(event) => startDrag(event, section.id)}
                onKeyDown={(event) => moveWithKeys(event, section.id)}
              >
                <GripVertical aria-hidden="true" />
              </button>
              <span className="kicker pt-2">{String(index + 1).padStart(2, "0")}</span>
              <div className="min-w-0 flex-1">
                <label className="sr-only" htmlFor={`section-${section.id}`}>
                  Section title
                </label>
                <input
                  id={`section-${section.id}`}
                  value={section.title}
                  className="serif w-full bg-transparent text-xl outline-none"
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      sections: current.sections.map((item) =>
                        item.id === section.id ? { ...item, title: event.target.value } : item,
                      ),
                    }))
                  }
                />
                <label className="sr-only" htmlFor={`section-note-${section.id}`}>
                  Notes for {section.title || "this section"}
                </label>
                <textarea
                  id={`section-note-${section.id}`}
                  className="outline-note mt-1"
                  rows={2}
                  maxLength={SECTION_NOTE_LIMIT}
                  value={section.note}
                  placeholder="Notes: what this section needs to do, or what goes in it"
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      sections: current.sections.map((item) =>
                        item.id === section.id ? { ...item, note: event.target.value.slice(0, SECTION_NOTE_LIMIT) } : item,
                      ),
                    }))
                  }
                />
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <p className="text-xs text-muted-foreground">
                    {countWords(plainText(project.drafts[section.id] ?? ""))} words on the linked draft page
                  </p>
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                    onClick={() => {
                      if (plainText(project.drafts[section.id] ?? "").trim()) setPendingDelete(section.id);
                      else remove(section.id);
                    }}
                  >
                    Remove section
                  </button>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {moved}
      </p>
      <Button
        type="button"
        className="mt-4"
        variant="outline"
        onClick={() => {
          const id = createId("sec");
          update((current) => ({
            ...current,
            sections: [...current.sections, { id, title: "New section", note: "" }],
            drafts: { ...current.drafts, [id]: "" },
          }));
        }}
      >
        Add a section
      </Button>
      {project.archivedDrafts.length > 0 ? (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm">Pages you removed</summary>
          <ul className="mt-2 grid gap-2">
            {project.archivedDrafts.map((item) => (
              <li key={`${item.id}-${item.archivedAt}`} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-medium">{item.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{plainText(item.text)}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <Dialog open={pending !== undefined && pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {pending?.title || "this section"}?</DialogTitle>
            <DialogDescription>
              The draft page has writing on it. Removing the section keeps a copy under “Pages you removed” and takes the card off the map.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              Keep the section
            </Button>
            <Button type="button" onClick={() => pendingDelete && remove(pendingDelete)}>
              Remove and keep a copy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
