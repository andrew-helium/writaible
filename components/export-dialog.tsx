"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardCopy, FileDown, FileText, Globe, Printer, type LucideIcon } from "lucide-react";
import { useProject } from "@/components/project-provider";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DEFAULT_EXPORT_OPTIONS, buildExport, exportClipboardHtml, exportPage, referenceEntries, referenceHeading, type ExportOptions, type ExportPiece } from "@/lib/export";
import { DOCX_TYPE, exportDocx } from "@/lib/export-docx";
import { sanitizeHtml } from "@/lib/rich-text";
import { cn } from "cn";

type Format = "docx" | "pdf" | "html" | "txt" | "copy";

const FORMATS: { id: Format; icon: LucideIcon; name: string; about: string }[] = [
  { id: "docx", icon: FileDown, name: "Word document (.docx)", about: "Opens in Word, Google Docs, and Pages. Best for handing in or editing further." },
  { id: "pdf", icon: Printer, name: "PDF or print", about: "Opens your browser’s print window. Choose “Save as PDF” there, or print it." },
  { id: "html", icon: Globe, name: "Web page (.html)", about: "One file that opens in any browser and looks the same everywhere." },
  { id: "txt", icon: FileText, name: "Plain text (.txt)", about: "The words only, with no formatting." },
  { id: "copy", icon: ClipboardCopy, name: "Copy to clipboard", about: "Paste it into an email, a form, or another document." },
];

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens the browser's print window on the piece alone, without the rest of the app around it. */
function print(page: string) {
  // A frame from an earlier print is no longer needed.
  document.querySelectorAll("iframe[data-export-print]").forEach((old) => old.remove());
  const frame = document.createElement("iframe");
  frame.setAttribute("data-export-print", "");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) return;
    view.focus();
    view.print();
  };
  frame.srcdoc = page;
  document.body.append(frame);
}

async function copy(piece: ExportPiece) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([exportClipboardHtml(piece)], { type: "text/html" }),
          "text/plain": new Blob([piece.text], { type: "text/plain" }),
        }),
      ]);
      return;
    } catch {
      // Some browsers only allow plain words on the clipboard.
    }
  }
  await navigator.clipboard.writeText(piece.text);
}

/** The ways to take the finished piece out of the app. It opens from the last step's Next button. */
export function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { project } = useProject();
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [status, setStatus] = useState<{ text: string; failed?: boolean } | null>(null);

  const sources = open ? referenceEntries(project).length : 0;
  const listName = referenceHeading(project.style);
  const piece = open ? buildExport(project, options, sanitizeHtml) : null;
  const empty = !piece || (piece.words === 0 && !/<img\b/i.test(piece.html));

  const set = (key: keyof ExportOptions, value: boolean) => {
    setOptions((current) => ({ ...current, [key]: value }));
    setStatus(null);
  };

  async function run(format: Format) {
    if (!piece || empty) return;
    try {
      if (format === "docx") {
        download(exportDocx(piece) as BlobPart, DOCX_TYPE, `${piece.fileBase}.docx`);
        setStatus({ text: `Saved ${piece.fileBase}.docx. Look in your Downloads folder.` });
      } else if (format === "html") {
        download(exportPage(piece), "text/html;charset=utf-8", `${piece.fileBase}.html`);
        setStatus({ text: `Saved ${piece.fileBase}.html. Look in your Downloads folder.` });
      } else if (format === "txt") {
        download(piece.text, "text/plain;charset=utf-8", `${piece.fileBase}.txt`);
        setStatus({ text: `Saved ${piece.fileBase}.txt. Look in your Downloads folder.` });
      } else if (format === "pdf") {
        print(exportPage(piece));
        setStatus({ text: "The print window is open. Choose “Save as PDF” as the printer to keep a PDF." });
      } else {
        await copy(piece);
        setStatus({ text: "Copied. Paste it wherever you need it." });
      }
    } catch {
      setStatus({ text: "That did not work in this browser. Try another way of exporting.", failed: true });
    }
  }

  const checks: { key: keyof ExportOptions; label: string; disabled?: boolean }[] = [
    { key: "title", label: "Title at the top" },
    { key: "headings", label: "Section headings" },
    {
      key: "references",
      label: sources ? `${listName} list in ${project.style} style (${sources} ${sources === 1 ? "source" : "sources"})` : `${listName} list (no sources saved yet)`,
      disabled: !sources,
    },
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setStatus(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="serif text-2xl">Export your writing</DialogTitle>
          <DialogDescription>
            {empty
              ? "There is nothing to export yet. Write something in a section first."
              : `“${piece.title}”, ${piece.words.toLocaleString()} ${piece.words === 1 ? "word" : "words"}. Set out in 12-point Times New Roman, double-spaced, with one-inch margins. Formatting you chose on the page is kept.`}
          </DialogDescription>
        </DialogHeader>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Include</legend>
          {checks.map((item) => (
            <label key={item.key} className={cn("flex items-center gap-2 text-sm", item.disabled && "opacity-60")}>
              <input
                type="checkbox"
                className="size-4 accent-(--primary)"
                checked={options[item.key] && !item.disabled}
                disabled={item.disabled}
                onChange={(event) => set(item.key, event.target.checked)}
              />
              {item.label}
            </label>
          ))}
        </fieldset>

        <div>
          <h3 className="mb-2 text-sm font-medium">Export as</h3>
          <ul className="grid gap-2">
            {FORMATS.map((format) => (
              <li key={format.id}>
                <button
                  type="button"
                  disabled={empty}
                  onClick={() => void run(format.id)}
                  className="flex w-full items-start gap-3 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  <format.icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{format.name}</span>
                    <span className="block text-sm text-muted-foreground">{format.about}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <p role="status" className={cn("min-h-5 text-sm", status?.failed && "text-destructive")}>
          {status?.text ?? ""}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Your project stays here, so you can keep working on it.</p>
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            Project home
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
