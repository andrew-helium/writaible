"use client";

import { useMemo, useState } from "react";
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
import { buildDisclosure } from "@/lib/disclosure";

/** The disclosure in a dialog over the AI use log, where it can be copied or downloaded. */
export function DisclosureDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { project } = useProject();
  const [copied, setCopied] = useState("");
  const disclosure = useMemo(() => buildDisclosure(project, project.log), [project]);

  async function copyDisclosure() {
    try {
      await navigator.clipboard.writeText(disclosure);
      setCopied("Copied.");
    } catch {
      setCopied("Select the text and copy it from there.");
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setCopied("");
        onOpenChange(next);
      }}
    >
      <DialogContent forceOverlay className="workflow-dialog disclosure-dialog">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="serif text-3xl leading-tight font-normal">Export disclosure</DialogTitle>
          <DialogDescription>
            This is the version you can hand in. To change what it includes, close this and use the checkboxes on each entry.
          </DialogDescription>
        </DialogHeader>
        <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-4 font-sans text-sm leading-6">
          {disclosure}
        </pre>
        <DialogFooter className="shrink-0 items-center">
          {copied ? (
            <p className="mr-auto text-sm" role="status">
              {copied}
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={downloadDisclosure}>
            Download .txt
          </Button>
          <Button type="button" onClick={() => void copyDisclosure()}>
            Copy disclosure
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
