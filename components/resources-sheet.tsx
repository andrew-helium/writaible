"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { GENRE_GUIDES, type GenreGuide, type GenreId } from "@/lib/genre-guides";
import type { StructureResult } from "@/lib/structure";

type StructureReply =
  | { ok: true; source: "offline" | "gemini"; notice: string; result: StructureResult }
  | { ok: false; error?: string };

function Guide({ guide }: { guide: GenreGuide }) {
  return (
    <div className="mt-4 grid gap-5">
      <p className="text-sm leading-6">{guide.summary}</p>
      {guide.frames.map((frame) => {
        const List = frame.ordered ? "ol" : "ul";
        return (
          <div key={frame.heading}>
            <h4 className="kicker">{frame.heading}</h4>
            <List className="mt-2 grid gap-2.5">
              {frame.parts.map((part, index) => (
                <li key={part.name} className="flex gap-3 text-sm leading-6">
                  <span aria-hidden="true" className="w-5 shrink-0 text-right font-mono text-xs leading-6 text-muted-foreground">
                    {frame.ordered ? index + 1 : "•"}
                  </span>
                  <span>
                    <span className="font-medium">{part.name}.</span>{" "}
                    <span className="text-muted-foreground">{part.does}</span>
                  </span>
                </li>
              ))}
            </List>
          </div>
        );
      })}
      <div>
        <h4 className="kicker">Keep in mind</h4>
        <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-sm leading-6 text-muted-foreground">
          {guide.keepInMind.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="kicker">Sources</h4>
        <ul className="mt-2 grid gap-1.5 text-xs leading-5 text-muted-foreground">
          {guide.sources.map((source) => (
            <li key={source.url}>
              <a className="underline underline-offset-4" href={source.url} target="_blank" rel="noreferrer">
                {source.title}
              </a>
              . {source.publisher}.
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function StructureFinder({ active, onOpenGuide }: { active: boolean; onOpenGuide: (id: GenreId) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reply, setReply] = useState<Extract<StructureReply, { ok: true }> | null>(null);
  const [gemini, setGemini] = useState<boolean | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancel = false;
    fetch("/api/gemini")
      .then((response) => response.json())
      .then((body: { configured?: boolean }) => {
        if (!cancel) setGemini(body.configured === true);
      })
      .catch(() => {
        if (!cancel) setGemini(null);
      });
    return () => {
      cancel = true;
    };
  }, [active]);

  async function submit() {
    setPending(true);
    setError("");
    setReply(null);
    try {
      const form = new FormData();
      if (file) form.set("file", file);
      else form.set("text", text);
      const response = await fetch("/api/structure", { method: "POST", body: form });
      const body = (await response.json()) as StructureReply;
      if (!response.ok || !body.ok) {
        setError(("error" in body && body.error) || "The outline could not be made.");
        return;
      }
      setReply(body);
    } catch {
      setError("The outline could not be made.");
    } finally {
      setPending(false);
    }
  }

  const matched = reply && reply.result.match !== "other" ? GENRE_GUIDES.find((guide) => guide.id === reply.result.match) : undefined;

  return (
    <section aria-labelledby="structure-heading" className="border-t border-border pt-6">
      <h3 id="structure-heading" className="serif text-2xl">
        See how a piece is built
      </h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Upload a piece of writing, such as a model paper or an article you are reading, and get its general structure. It
        does not have to fit one of the genres above.
      </p>
      <label htmlFor="structure-file" className="mt-4 block text-sm font-medium">
        Upload a file
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          id="structure-file"
          type="file"
          accept=".docx,.pdf,.txt,.md,text/plain,application/pdf"
          className="max-w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-background file:px-2.5 file:py-1.5 file:text-sm"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setError("");
          }}
        />
        {file ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setFile(null);
              if (fileInput.current) fileInput.current.value = "";
            }}
          >
            Remove file
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Word (.docx), PDF, or plain text, up to 4 MB.</p>
      {file ? null : (
        <>
          <label htmlFor="structure-text" className="mt-4 block text-sm font-medium">
            Or paste the text
          </label>
          <Textarea
            id="structure-text"
            className="mt-2 max-h-48 min-h-24"
            value={text}
            placeholder="Paste the piece here."
            onChange={(event) => setText(event.target.value)}
          />
        </>
      )}
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        {gemini
          ? "A Gemini key is set, so the piece is sent to Gemini to be outlined."
          : "No Gemini key is set, so a built-in reader outlines the piece from its headings and paragraph breaks. It stays on this device, and PDFs need a key."}
      </p>
      <Button type="button" className="mt-3" disabled={pending || (!file && text.trim().length === 0)} onClick={() => void submit()}>
        {pending ? "Reading the piece" : "Show structure"}
      </Button>
      {error ? (
        <p className="mt-3 text-sm leading-6 text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {reply ? (
        <div className="mt-4 rounded-xl border border-border bg-background/70 p-4" role="status">
          <p className="kicker">Kind of writing</p>
          <p className="mt-1 text-sm leading-6 font-medium">{reply.result.genre}</p>
          {matched ? (
            <p className="mt-1 text-sm leading-6">
              Closest guide:{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => onOpenGuide(matched.id)}>
                {matched.label}
              </button>
            </p>
          ) : (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">It was not matched to one of the guides above.</p>
          )}
          {reply.result.overview ? <p className="mt-3 text-sm leading-6">{reply.result.overview}</p> : null}
          <p className="kicker mt-4">Structure</p>
          <ol className="mt-2 grid gap-3">
            {reply.result.parts.map((part, index) => (
              <li key={`${index}-${part.name}`} className="flex gap-3 text-sm leading-6">
                <span aria-hidden="true" className="w-5 shrink-0 text-right font-mono text-xs leading-6 text-muted-foreground">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="font-medium">{part.name}.</span>{" "}
                  <span className="text-muted-foreground">{part.purpose}</span>
                  {part.opening ? (
                    <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">Starts: “{part.opening}…”</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">{reply.notice}</p>
        </div>
      ) : null}
    </section>
  );
}

export function ResourcesSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [genre, setGenre] = useState<GenreId>(GENRE_GUIDES[0].id);
  const guidesTop = useRef<HTMLHeadingElement>(null);
  const guide = GENRE_GUIDES.find((item) => item.id === genre) ?? GENRE_GUIDES[0];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="serif text-2xl">Resources</SheetTitle>
          <SheetDescription>
            Short guides to how common kinds of academic writing are put together, and a way to see the structure of a piece
            you bring.
          </SheetDescription>
        </SheetHeader>
        <div className="grid gap-8 px-4 pb-6">
          <section aria-labelledby="genre-guides-heading">
            <h3 id="genre-guides-heading" ref={guidesTop} className="serif scroll-mt-4 text-2xl">
              Genre guides
            </h3>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Genre">
              {GENRE_GUIDES.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="sm"
                  variant={item.id === genre ? "default" : "outline"}
                  aria-pressed={item.id === genre}
                  onClick={() => setGenre(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <Guide guide={guide} />
          </section>
          <StructureFinder
            active={open}
            onOpenGuide={(id) => {
              setGenre(id);
              guidesTop.current?.scrollIntoView({ block: "start" });
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
