"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProjectLibrary } from "@/components/project-library";
import { ResourcesSheet } from "@/components/resources-sheet";
import { useProject } from "@/components/project-provider";
import { SettingsSheet } from "@/components/settings-sheet";
import { Button } from "@/components/ui/button";
import { projectLabel } from "@/lib/project-data";

export function TopBar({
  actions,
}: {
  actions?: React.ReactNode;
}) {
  const { project, saveError } = useProject();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);

  useEffect(() => {
    const title = projectLabel(project);
    document.title = title === "Untitled project" ? "WritAIble" : `${title} · WritAIble`;
  }, [project]);

  useEffect(() => {
    const open = () => {
      setSettingsOpen(false);
      setResourcesOpen(false);
      setProjectsOpen(true);
    };
    window.addEventListener("writable-open-projects", open);
    return () => window.removeEventListener("writable-open-projects", open);
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full border border-border bg-card" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 3.5h4.2c.7 1.3 1.1 2.2 1.1 4.5 0-2.3.4-3.2 1.1-4.5H13" stroke="currentColor" strokeWidth="1.2" />
              <path d="M8 3.2v9.3" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </span>
          <span className="serif text-lg leading-none tracking-tight">WritAIble</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={projectsOpen}
            onClick={() => {
              setSettingsOpen(false);
              setResourcesOpen(false);
              setProjectsOpen(true);
            }}
          >
            Projects
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={resourcesOpen}
            onClick={() => {
              setProjectsOpen(false);
              setSettingsOpen(false);
              setResourcesOpen(true);
            }}
          >
            Resources
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={settingsOpen}
            onClick={() => {
              setProjectsOpen(false);
              setResourcesOpen(false);
              setSettingsOpen(true);
            }}
          >
            Settings
          </Button>
          {actions}
        </div>
      </div>
      <ProjectLibrary open={projectsOpen} onOpenChange={setProjectsOpen} />
      <ResourcesSheet open={resourcesOpen} onOpenChange={setResourcesOpen} />
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
      {saveError ? (
        <p className="mx-auto max-w-6xl px-4 pb-2 text-sm text-destructive sm:px-6" role="status">
          {saveError}
        </p>
      ) : null}
    </header>
  );
}
