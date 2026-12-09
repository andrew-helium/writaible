"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type ImportMode = "append" | "replace";

type ImportReply = { ok: true; html: string; name: string } | { ok: false; error?: string };

/** Brings an existing Word file or link-shared Google Doc onto a writing page. */
export function ImportDocument({
  open,
  onOpenChange,
  pageLabel,
  hasContent,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageLabel: string;
  hasContent: boolean;
  onImport: (html: string, mode: ImportMode) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [mode, setMode] = useState<ImportMode>("append");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function close() {
    setFile(null);
    setLink("");
    setMode("append");
    setError("");
    onOpenChange(false);
  }

  async function submit() {
    setPending(true);
    setError("");
    try {
      const form = new FormData();
      if (file) form.set("file", file);
      else form.set("url", link.trim());
      const response = await fetch("/api/import", { method: "POST", body: form });
      const body = (await response.json()) as ImportReply;
      if (!response.ok || !body.ok) {
        setError(("error" in body && body.error) || "That document could not be added.");
        return;
      }
      onImport(body.html, hasContent ? mode : "replace");
      close();
    } catch {
      setError("That document could not be added.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an existing document</DialogTitle>
          <DialogDescription>
            Bring writing you already have onto “{pageLabel}”. Headings, lists, tables, links, and bold, italic, and underline
            come with it. Fonts, sizes, images, footnotes, and comments do not.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div>
            <label htmlFor="import-file" className="block text-sm font-medium">
              Word document
            </label>
            <input
              ref={fileInput}
              id="import-file"
              type="file"
              accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="mt-2 max-w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-background file:px-2.5 file:py-1.5 file:text-sm"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError("");
              }}
            />
            <p className="mt-1 text-xs leading-5 text-muted-foreground">A .docx or plain text file, up to 10 MB.</p>
          </div>
          {file ? null : (
            <div>
              <label htmlFor="import-link" className="block text-sm font-medium">
                Or a Google Doc link
              </label>
              <Input
                id="import-link"
                className="mt-2"
                type="url"
                inputMode="url"
                value={link}
                placeholder="https://docs.google.com/document/d/…"
                onChange={(event) => {
                  setLink(event.target.value);
                  setError("");
                }}
              />
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                The doc has to be shared as “Anyone with the link can view.” For a private doc, choose File, Download,
                Microsoft Word (.docx) in Google Docs and upload that file here.
              </p>
            </div>
          )}
          {hasContent ? (
            <fieldset>
              <legend className="text-sm font-medium">This page already has writing</legend>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input type="radio" name="import-mode" checked={mode === "append"} onChange={() => setMode("append")} />
                Add the document to the end
              </label>
              <label className="mt-1 flex items-center gap-2 text-sm">
                <input type="radio" name="import-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
                Replace what is on the page
              </label>
            </fieldset>
          ) : null}
          {error ? (
            <p className="text-sm leading-6 text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="button" disabled={pending || (!file && link.trim().length === 0)} onClick={() => void submit()}>
            {pending ? "Adding" : "Add document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
