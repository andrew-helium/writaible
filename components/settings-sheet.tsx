"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useProject } from "@/components/project-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { WorkflowEditor } from "@/components/workflow-editor";
import { OFFLOADING_WARNING, TUTOR_FUNCTIONS, type TutorFunctionId } from "@/lib/types";
import { showOffloadingWarning } from "@/lib/tutor-allowance";

// The key box saves into .env.local, which only works on the developer's own computer. A deployed site uses the
// GEMINI_API_KEY set in its host's environment.
const CAN_SAVE_KEY = process.env.NODE_ENV === "development";

type GeminiStatus = {
  configured: boolean;
  model: string;
};

export function SettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { project, update } = useProject();
  const [status, setStatus] = useState<GeminiStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    setNotice("");
    fetch("/api/gemini")
      .then((response) => response.json())
      .then((body: GeminiStatus) => {
        if (!cancel) setStatus(body);
      })
      .catch(() => {
        if (!cancel) setStatus(null);
      });
    return () => {
      cancel = true;
    };
  }, [open]);

  async function saveKey() {
    setPending(true);
    setNotice("");
    try {
      const response = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string; configured?: boolean; model?: string };
      if (!response.ok || !body.ok) {
        setNotice(body.error || "The key could not be saved.");
        return;
      }
      setApiKey("");
      setStatus({ configured: true, model: body.model || status?.model || "gemini-3.1-flash-lite" });
      setNotice("Saved in .env.local on this computer. The key is not stored in the browser. Restart the dev server if a tutor request still uses the built-in tutor.");
    } catch {
      setNotice("The key could not be saved.");
    } finally {
      setPending(false);
    }
  }

  function setFunction(id: TutorFunctionId, checked: boolean) {
    update((current) => ({
      ...current,
      tutorAllowance: { ...current.tutorAllowance, [id]: checked },
      tutorBypass: (current.tutorBypass ?? []).filter((item) => item !== id),
    }));
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="serif text-2xl">Settings</SheetTitle>
        </SheetHeader>
        <div className="grid gap-8 px-4 pb-6">
          <WorkflowEditor active={open} />
          <fieldset className="border-t border-border pt-6">
            <legend id="tutor-functions-heading" className="serif text-2xl">
              Allowed functions of the AI tutor
            </legend>
            <div className="mt-4 grid gap-4">
              {TUTOR_FUNCTIONS.map((item) => (
                <label key={item.id} className="flex items-start gap-3" htmlFor={`tutor-function-${item.id}`}>
                  <Checkbox
                    id={`tutor-function-${item.id}`}
                    className="mt-1"
                    checked={project.tutorAllowance[item.id]}
                    onCheckedChange={(checked) => setFunction(item.id, checked)}
                  />
                  <span>
                    <span className="text-sm font-medium">{item.label}</span>
                    <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">{item.description}</span>
                    {!project.tutorAllowance[item.id] && (project.tutorBypass ?? []).includes(item.id) ? (
                      <span className="mt-1 block text-sm leading-6">
                        Lifted: you chose to see an answer anyway.
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
            {showOffloadingWarning(project.tutorAllowance) ? (
              <p className="mt-4 text-sm font-bold leading-6 text-red-600" role="status">
                {OFFLOADING_WARNING}
              </p>
            ) : null}
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Chen, X. (2026). Layer-sensitive cognitive offloading in generative AI-assisted writing: Supported performance and
              independent no-AI outcomes. <cite>Frontiers in Psychology</cite>, <i>17</i>, 1906199.{" "}
              <a
                className="underline underline-offset-4"
                href="https://doi.org/10.3389/fpsyg.2026.1906199"
                target="_blank"
                rel="noreferrer"
              >
                https://doi.org/10.3389/fpsyg.2026.1906199
              </a>
            </p>
          </fieldset>
          {CAN_SAVE_KEY ? (
            <section aria-labelledby="gemini-heading" className="border-t border-border pt-6">
              <h2 id="gemini-heading" className="serif text-2xl">
                Gemini API key
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {status?.configured
                  ? `A key is set for ${status.model}. Asking the tutor can send the open page to Gemini.`
                  : "No key is set, so the tutor stays on this device. A key from Google AI Studio lets the same questions go to Gemini. It is saved only in .env.local."}
              </p>
              <p className="mt-2 text-sm leading-6">
                <a className="underline underline-offset-4" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                  Get a Gemini API key
                </a>
              </p>
              <label htmlFor="gemini-api-key" className="mt-4 block text-sm font-medium">
                API key
              </label>
              <Input
                id="gemini-api-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                placeholder="Paste the key"
                className="mt-2"
                onChange={(event) => setApiKey(event.target.value)}
              />
              <Button type="button" className="mt-3" disabled={pending || apiKey.trim().length === 0} onClick={() => void saveKey()}>
                {pending ? "Saving" : "Save API key"}
              </Button>
              {notice ? (
                <p className="mt-3 text-sm leading-6 text-muted-foreground" role="status">
                  {notice}
                </p>
              ) : null}
            </section>
          ) : (
            <section aria-labelledby="gemini-heading" className="border-t border-border pt-6">
              <h2 id="gemini-heading" className="serif text-2xl">
                Gemini
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {status?.configured
                  ? `This site's tutor uses ${status.model}. Asking the tutor can send the open page to Gemini. Each visitor has a limit on Gemini questions; past it, the built-in tutor answers on this device.`
                  : "The tutor runs on this device. Nothing you write is sent to Gemini."}
              </p>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
