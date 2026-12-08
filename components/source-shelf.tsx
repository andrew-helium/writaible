"use client";

import { useState } from "react";
import { Field } from "@/components/field";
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
import { missingFields } from "@/lib/citations";
import { parseReferences } from "@/lib/citations";
import { createId, safeHttpUrl } from "@/lib/text";
import { emptySource, type SourceKind, type SourceRecord } from "@/lib/types";

const KINDS: { value: SourceKind; label: string }[] = [
  { value: "journal", label: "Journal article" },
  { value: "book", label: "Book" },
  { value: "chapter", label: "Book chapter" },
  { value: "webpage", label: "Web page" },
  { value: "report", label: "Report" },
  { value: "other", label: "Other" },
];

export function SourceShelf() {
  const { project, update } = useProject();
  const [editing, setEditing] = useState<SourceRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");

  function saveSource(source: SourceRecord) {
    update((current) => {
      const exists = current.sources.some((item) => item.id === source.id);
      return {
        ...current,
        sources: exists
          ? current.sources.map((item) => (item.id === source.id ? source : item))
          : [...current.sources, source],
      };
    });
    setEditing(null);
  }

  return (
    <section aria-labelledby="source-shelf-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="source-shelf-heading" className="serif text-2xl">
            Source shelf
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            PDFs stay on your computer. This browser keeps the file name and the notes you type.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => setEditing({ ...emptySource(), id: createId("src"), origin: "manual" })}
        >
          Add a source
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setImportOpen(true)}>
          Paste Zotero
        </Button>
        <label className="inline-flex">
          <span className="sr-only">Add a PDF by file name</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setEditing({
                ...emptySource(),
                id: createId("src"),
                origin: "pdf",
                kind: "report",
                fileName: file.name,
                title: file.name.replace(/\.pdf$/i, ""),
              });
            }}
          />
          <span className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-border bg-background px-2.5 text-[0.8rem]">
            Add a PDF
          </span>
        </label>
      </div>
      {project.sources.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          The shelf is empty. Add a source you have actually opened, or paste a BibTeX or RIS export from Zotero.
        </p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {project.sources.map((source) => {
            const gaps = missingFields(source, project.style);
            const href = safeHttpUrl(source.url);
            return (
              <li key={source.id} className="rounded-xl border border-border bg-background/70 p-3">
                <p className="kicker">
                  {source.origin === "zotero" ? "Zotero" : source.origin === "pdf" ? "PDF" : "Saved"} · {source.kind}
                </p>
                <p className="mt-1 text-sm font-medium">{source.title || "Untitled source"}</p>
                <p className="text-xs text-muted-foreground">
                  {source.authors || "Author not entered"}
                  {source.year ? ` · ${source.year}` : " · year open"}
                </p>
                {source.fileName ? <p className="mt-1 text-xs text-muted-foreground">File name: {source.fileName}</p> : null}
                {href ? (
                  <a className="mt-1 inline-block text-xs underline-offset-2 hover:underline" href={href} target="_blank" rel="noreferrer">
                    Open saved link
                  </a>
                ) : null}
                {gaps.length > 0 ? (
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Still open for {project.style}: {gaps.map((gap) => gap.label).join(", ")}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Required {project.style} fields are filled. Check them against the source.</p>
                )}
                <div className="mt-2 flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setEditing(source)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      update((current) => ({
                        ...current,
                        sources: current.sources.filter((item) => item.id !== source.id),
                      }))
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.title ? "Edit source" : "Add a source"}</DialogTitle>
            <DialogDescription>
              Leave a field blank when you do not know it. The citation desk will keep it open for review.
            </DialogDescription>
          </DialogHeader>
          {editing ? (
            <SourceForm
              source={editing}
              onChange={setEditing}
              onCancel={() => setEditing(null)}
              onSave={() => saveSource(editing)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Paste a Zotero export</DialogTitle>
            <DialogDescription>BibTeX or RIS. Each record becomes a source marked Zotero. Unknown fields stay blank.</DialogDescription>
          </DialogHeader>
          <Field id="zotero-export" label="BibTeX or RIS">
            <Textarea
              id="zotero-export"
              value={importText}
              className="min-h-40 font-mono text-xs"
              onChange={(event) => setImportText(event.target.value)}
            />
          </Field>
          {importError ? (
            <p className="text-sm text-destructive" role="alert">
              {importError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                const parsed = parseReferences(importText);
                if (parsed.length === 0) {
                  setImportError("No BibTeX or RIS records were found in that paste.");
                  return;
                }
                update((current) => ({
                  ...current,
                  sources: [
                    ...current.sources,
                    ...parsed.map((item) => ({ ...emptySource(), ...item, id: createId("src"), origin: "zotero" as const })),
                  ],
                }));
                setImportText("");
                setImportError("");
                setImportOpen(false);
              }}
            >
              Add records
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function SourceForm({
  source,
  onChange,
  onSave,
  onCancel,
}: {
  source: SourceRecord;
  onChange: (source: SourceRecord) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  function set<K extends keyof SourceRecord>(key: K, value: SourceRecord[K]) {
    onChange({ ...source, [key]: value });
  }
  const fields: { key: keyof SourceRecord; label: string }[] = [
    { key: "title", label: "Title" },
    { key: "authors", label: "Authors" },
    { key: "year", label: "Year" },
    { key: "container", label: "Container, journal, book, or site" },
    { key: "volume", label: "Volume" },
    { key: "issue", label: "Issue" },
    { key: "pages", label: "Pages" },
    { key: "publisher", label: "Publisher" },
    { key: "doi", label: "DOI" },
    { key: "url", label: "URL" },
    { key: "accessed", label: "Date accessed" },
  ];
  return (
    <form
      className="grid max-h-[60vh] min-w-0 gap-3 overflow-x-hidden overflow-y-auto pr-1"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <Field id="source-kind" label="Source type">
        <select
          id="source-kind"
          className="field-select"
          value={source.kind}
          onChange={(event) => set("kind", event.target.value as SourceKind)}
        >
          {KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </Field>
      {fields.map((field) => (
        <Field key={field.key} id={`source-${field.key}`} label={field.label}>
          <Input
            id={`source-${field.key}`}
            value={String(source[field.key] ?? "")}
            onChange={(event) => set(field.key, event.target.value)}
          />
        </Field>
      ))}
      <Field id="source-abstract" label="Abstract or what it studied">
        <Textarea id="source-abstract" value={source.abstract} onChange={(event) => set("abstract", event.target.value)} />
      </Field>
      <Field id="source-notes" label="Your notes">
        <Textarea id="source-notes" value={source.notes} onChange={(event) => set("notes", event.target.value)} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save source</Button>
      </DialogFooter>
    </form>
  );
}
