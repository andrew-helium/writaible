"use client";

import { useState } from "react";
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
import { moveSection } from "@/lib/workflow";

export function OutlineBoard() {
  const { project, update } = useProject();
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const pending = project.sections.find((section) => section.id === pendingDelete);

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
      <ol className="mt-6 grid gap-3" aria-label="Outline sections">
        {project.sections.map((section, index) => (
          <li key={section.id} className="rounded-2xl border border-border bg-background/50 p-3">
            <div className="flex items-start gap-3">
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
                <p className="mt-1 text-xs text-muted-foreground">
                  {countWords(plainText(project.drafts[section.id] ?? ""))} words on the linked draft page
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Move ${section.title || "section"} up`}
                  disabled={index === 0}
                  onClick={() => update((current) => ({ ...current, sections: moveSection(current.sections, section.id, -1) }))}
                >
                  Up
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Move ${section.title || "section"} down`}
                  disabled={index === project.sections.length - 1}
                  onClick={() => update((current) => ({ ...current, sections: moveSection(current.sections, section.id, 1) }))}
                >
                  Down
                </Button>
              </div>
            </div>
            <button
              type="button"
              className="mt-2 text-xs text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => {
                if (plainText(project.drafts[section.id] ?? "").trim()) setPendingDelete(section.id);
                else remove(section.id);
              }}
            >
              Remove section
            </button>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        className="mt-4"
        variant="outline"
        onClick={() => {
          const id = createId("sec");
          update((current) => ({
            ...current,
            sections: [...current.sections, { id, title: "New section" }],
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
