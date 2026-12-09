"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { projectLabel } from "@/lib/project-data";
import { formatWhen } from "@/lib/text";
import type { Project } from "@/lib/types";

function whenLabel(project: Project) {
  const time = Date.parse(project.updatedAt);
  if (!Number.isFinite(time) || time < Date.UTC(2000, 0, 1)) return "Not started";
  return formatWhen(project.updatedAt);
}

export function ProjectLibrary({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { project, projects, openProject, createProject, createSampleProject, deleteProject } = useProject();
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const listed = projects.slice().sort((a, b) => {
    if (a.id === project.id) return -1;
    if (b.id === project.id) return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  function goHome() {
    onOpenChange(false);
    router.push("/");
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="serif text-2xl">Projects</SheetTitle>
            <SheetDescription>Saved in this browser. Opening one brings its prompts back to the desk.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-3 px-4 pb-6">
            <Button
              type="button"
              onClick={() => {
                createProject();
                goHome();
              }}
            >
              New project
            </Button>
            <div>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  createSampleProject();
                  goHome();
                }}
              >
                Add a sample project
              </Button>
              <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                A student essay on school start times with every step filled in, for trying the tutor. The draft has problems left in it on purpose.
              </p>
            </div>
            <ul className="grid gap-2">
              {listed.map((item) => {
                const current = item.id === project.id;
                return (
                  <li key={item.id} className="rounded-xl border border-border bg-background/70 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{projectLabel(item)}</p>
                        <p className="kicker mt-1">{current ? "Current · " : ""}{whenLabel(item)}</p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          openProject(item.id);
                          goHome();
                        }}
                      >
                        Open
                      </Button>
                    </div>
                    <button
                      type="button"
                      className="mt-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
                      onClick={() => setPendingDelete(item)}
                    >
                      Delete
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </SheetContent>
      </Sheet>
      <Dialog open={pendingDelete !== null} onOpenChange={(next) => !next && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this project?</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? `“${projectLabel(pendingDelete)}” and its pages, sources, and AI use log will be removed from this browser.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              Keep project
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!pendingDelete) return;
                const wasActive = pendingDelete.id === project.id;
                deleteProject(pendingDelete.id);
                setPendingDelete(null);
                if (wasActive) goHome();
              }}
            >
              Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
