"use client";

import { useState } from "react";
import { RotateCcw, Save, Trash2 } from "lucide-react";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  cachedChanges,
  changeSummary,
  changeTotals,
  draftSections,
  hasUnsavedChanges,
  removeVersion,
  restorePlan,
  restoreVersion,
  sameSections,
  saveVersion,
  setVersionNote,
  versionChanges,
  type SectionChange,
} from "@/lib/revisions";
import { createId, formatWhen } from "@/lib/text";
import type { RevisionSection, RevisionVersion } from "@/lib/types";
import { cn } from "cn";

/** The entry for the draft as it stands, when it has changes no version holds yet. */
const CURRENT = "current";

const KIND_LABEL: Record<RevisionVersion["kind"], string> = {
  saved: "Saved by you",
  auto: "Kept automatically",
  restore: "Kept before a restore",
};

const STATUS_LABEL: Partial<Record<SectionChange["status"], string>> = {
  same: "No changes",
  new: "New section",
  gone: "Section removed",
};

interface Entry {
  id: string;
  title: string;
  tag: string;
  note: string;
  sections: RevisionSection[];
  changes: SectionChange[];
  version: RevisionVersion | null;
}

function Counts({ changes }: { changes: SectionChange[] }) {
  const { added, removed } = changeTotals(changes);
  if (changes.some((change) => change.status === "first") || (added === 0 && removed === 0)) {
    return <span className="text-xs text-muted-foreground">{changeSummary(changes)}</span>;
  }
  return (
    <span className="text-xs">
      <span className="sr-only">{changeSummary(changes)}</span>
      {added > 0 ? (
        <span aria-hidden="true" className="history-count-add">
          +{added}{" "}
        </span>
      ) : null}
      {removed > 0 ? (
        <span aria-hidden="true" className="history-count-del">
          −{removed}{" "}
        </span>
      ) : null}
      <span aria-hidden="true" className="text-muted-foreground">
        words
      </span>
    </span>
  );
}

function SectionDiff({ change, showChanges }: { change: SectionChange; showChanges: boolean }) {
  if (!showChanges && change.status === "gone") return null;
  const parts = showChanges ? change.parts : change.parts.filter((part) => part.kind !== "removed");
  const label = showChanges ? STATUS_LABEL[change.status] : undefined;
  return (
    <section className="history-section" data-status={showChanges ? change.status : undefined}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="serif text-xl leading-tight">{change.title}</h3>
        {label ? <span className="history-tag">{label}</span> : null}
      </div>
      {parts.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nothing written in this section.</p>
      ) : (
        <p className="serif mt-2 text-base leading-7 whitespace-pre-wrap">
          {parts.map((part, index) =>
            !showChanges || part.kind === "same" ? (
              <span key={index}>{part.text}</span>
            ) : part.kind === "added" ? (
              <ins key={index} className="diff-add">
                {part.text}
              </ins>
            ) : (
              <del key={index} className="diff-del">
                {part.text}
              </del>
            ),
          )}
        </p>
      )}
    </section>
  );
}

/**
 * The edit history of the draft, laid out like a document's version history: the versions on one
 * side, newest first, and on the other the draft as it was in the chosen version, with what that
 * version added and removed marked. Each version carries a note, and any version can be restored.
 */
export function EditHistory({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { project, update } = useProject();
  const [picked, setPicked] = useState(CURRENT);
  const [showChanges, setShowChanges] = useState(true);
  const [confirming, setConfirming] = useState<"restore" | "delete" | null>(null);
  const [notice, setNotice] = useState("");

  const revisions = project.revisions;
  const now = draftSections(project);
  const unsaved = hasUnsavedChanges(project);

  const entries: Entry[] = [];
  if (unsaved) {
    entries.push({
      id: CURRENT,
      title: "Current draft",
      tag: revisions.length ? "Not saved as a version yet" : "No versions yet",
      note: project.revisionPriority,
      sections: now,
      changes: versionChanges(revisions[0]?.sections ?? null, now),
      version: null,
    });
  }
  revisions.forEach((version, index) => {
    entries.push({
      id: version.id,
      title: formatWhen(version.savedAt),
      tag: !unsaved && index === 0 ? `${KIND_LABEL[version.kind]} · Current draft` : KIND_LABEL[version.kind],
      note: version.note,
      sections: version.sections,
      changes: cachedChanges(revisions[index + 1]?.sections ?? null, version.sections),
      version,
    });
  });

  const entry = entries.find((item) => item.id === picked) ?? entries[0];
  const isDraft = !entry.version || sameSections(entry.sections, now);
  const plan = entry.version ? restorePlan(project, entry.version) : null;
  const hasEarlier = !entry.changes.some((change) => change.status === "first");

  function pick(id: string) {
    setPicked(id);
    setConfirming(null);
    setNotice("");
  }

  function save() {
    const id = createId("rev");
    const at = new Date().toISOString();
    update((current) => saveVersion(current, "saved", at, id));
    setPicked(id);
    setNotice("Saved as a version.");
  }

  function restore() {
    if (!entry.version) return;
    const versionId = entry.version.id;
    const label = formatWhen(entry.version.savedAt);
    const id = createId("rev");
    const at = new Date().toISOString();
    update((current) => restoreVersion(current, versionId, at, id));
    setConfirming(null);
    setPicked(CURRENT);
    setNotice(`Your draft is back to the version from ${label}. The draft as it was is kept in the history.`);
  }

  function remove() {
    if (!entry.version) return;
    const versionId = entry.version.id;
    const label = formatWhen(entry.version.savedAt);
    // The next older version takes its place on screen, or the newer one when it was the oldest.
    const at = entries.findIndex((item) => item.id === versionId);
    const next = entries[at + 1] ?? entries[at - 1];
    update((current) => removeVersion(current, versionId));
    setConfirming(null);
    setPicked(next?.id ?? CURRENT);
    setNotice(`Deleted the version from ${label}. Your draft was not changed.`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setConfirming(null);
          setNotice("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="history-dialog sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="serif text-2xl">Edit history</DialogTitle>
          <DialogDescription>
            Choose a version to see what it added and removed. Restoring one puts its text back in your draft, and deleting one takes it out of this list.
          </DialogDescription>
        </DialogHeader>

        <div className="history-body">
          <nav aria-label="Versions" className="history-list">
            <ol>
              {entries.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="history-item"
                    aria-current={item.id === entry.id ? "true" : undefined}
                    onClick={() => pick(item.id)}
                  >
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="block text-xs text-muted-foreground">{item.tag}</span>
                    <Counts changes={item.changes} />
                    {item.note.trim() ? <span className="history-item-note">{item.note.trim()}</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <div className="history-view">
            <div className="history-bar">
              <div className="min-w-0">
                <p className="text-sm font-medium">{entry.title}</p>
                <p className="text-xs text-muted-foreground">
                  {hasEarlier ? "Compared with the version before it." : "The earliest version kept, so there is nothing to compare it with."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className={cn("flex items-center gap-2 text-sm", !hasEarlier && "opacity-50")}>
                  <input
                    type="checkbox"
                    className="size-4 accent-(--primary)"
                    checked={showChanges && hasEarlier}
                    disabled={!hasEarlier}
                    onChange={(event) => setShowChanges(event.target.checked)}
                  />
                  Show changes
                </label>
                {entry.version ? (
                  <>
                    <Button type="button" size="sm" disabled={isDraft || confirming !== null} onClick={() => setConfirming("restore")}>
                      <RotateCcw aria-hidden="true" />
                      Restore this version
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={confirming !== null} onClick={() => setConfirming("delete")}>
                      <Trash2 aria-hidden="true" />
                      Delete this version
                    </Button>
                  </>
                ) : (
                  <Button type="button" size="sm" disabled={now.length === 0} onClick={save}>
                    <Save aria-hidden="true" />
                    Save this version
                  </Button>
                )}
              </div>
            </div>

            {entry.version && isDraft ? (
              <p className="text-xs text-muted-foreground">Your draft already matches this version.</p>
            ) : null}

            {confirming === "delete" && entry.version ? (
              <div className="history-confirm" data-kind="delete" role="group" aria-label="Delete this version">
                <p className="text-sm leading-6">
                  Delete this version from the history? It cannot be brought back. Your draft and the other versions are not changed.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="destructive" onClick={remove}>
                    Delete
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            {confirming === "restore" && plan ? (
              <div className="history-confirm" role="group" aria-label="Restore this version">
                <p className="text-sm leading-6">
                  Put this version’s text back in your draft? The draft as it is now is kept in the history first, so you can return to it.
                  {plan.missing.length
                    ? ` ${plan.missing.join(", ")} ${plan.missing.length === 1 ? "is" : "are"} no longer on the outline and will not come back.`
                    : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={restore}>
                    Restore
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            <p role="status" className={cn("text-sm text-primary", !notice && "sr-only")}>
              {notice}
            </p>

            <div className="grid gap-1.5">
              <label className="text-sm font-medium" htmlFor="history-note">
                {entry.version ? "Revision priority for this version" : "Revision priority"}
              </label>
              <Textarea
                id="history-note"
                className="min-h-12"
                value={entry.note}
                placeholder={entry.version ? "What were you trying to change in this version?" : "What are you trying to change in this pass?"}
                onChange={(event) => {
                  const value = event.target.value.slice(0, 2000);
                  const versionId = entry.version?.id;
                  update((current) => (versionId ? setVersionNote(current, versionId, value) : { ...current, revisionPriority: value }));
                }}
              />
              {entry.version ? null : (
                <p className="text-xs text-muted-foreground">Saving this version keeps this note with it.</p>
              )}
            </div>

            {showChanges && hasEarlier ? (
              <p className="text-xs text-muted-foreground">
                <ins className="diff-add">Added</ins> <del className="diff-del">Removed</del>{" "}
                <span>Formatting is not compared, but restoring a version brings its formatting back.</span>
              </p>
            ) : null}

            <div className="history-paper">
              {entry.changes.length === 0 ? (
                <p className="text-sm text-muted-foreground">There are no sections in this version.</p>
              ) : (
                entry.changes.map((change) => <SectionDiff key={change.id} change={change} showChanges={showChanges && hasEarlier} />)
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
