"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import { emptyProject, normalizeProject } from "@/lib/project-data";
import { sampleEssayProject } from "@/lib/sample-essay";
import type { Project } from "@/lib/types";
import { reconcileOrder } from "@/lib/workflow";

const LIBRARY_KEY = "writable-library-v1";
const LEGACY_KEY = "writable-project-v1";

export type ProjectLibrary = {
  activeId: string;
  projects: Project[];
};

const SERVER_PROJECT: Project = {
  ...emptyProject(),
  id: "project_local",
  updatedAt: new Date(0).toISOString(),
};
const SERVER_LIBRARY: ProjectLibrary = { activeId: SERVER_PROJECT.id, projects: [SERVER_PROJECT] };

let cachedStamp = "";
let cachedLibrary: ProjectLibrary = SERVER_LIBRARY;

function touch(project: Project) {
  return {
    ...project,
    customOrder: reconcileOrder(project.customOrder, project.sections),
    updatedAt: new Date().toISOString(),
  };
}

function parseLibrary(raw: string): ProjectLibrary | null {
  try {
    const data = JSON.parse(raw) as { activeId?: unknown; projects?: unknown };
    if (!Array.isArray(data.projects)) return null;
    const projects = data.projects.map((item) => normalizeProject(item));
    if (projects.length === 0) return null;
    const activeId = projects.some((project) => project.id === data.activeId) ? String(data.activeId) : projects[0].id;
    return { activeId, projects };
  } catch {
    return null;
  }
}

function decode(raw: string, legacy: string): ProjectLibrary {
  if (raw) {
    const parsed = parseLibrary(raw);
    if (parsed) return parsed;
  }
  if (legacy) {
    try {
      const project = normalizeProject(JSON.parse(legacy));
      return { activeId: project.id, projects: [project] };
    } catch {
      return SERVER_LIBRARY;
    }
  }
  return SERVER_LIBRARY;
}

function readLibrary() {
  if (typeof window === "undefined") return SERVER_LIBRARY;
  const raw = localStorage.getItem(LIBRARY_KEY) ?? "";
  const legacy = localStorage.getItem(LEGACY_KEY) ?? "";
  const stamp = `${raw}\n${legacy}`;
  if (stamp === cachedStamp) return cachedLibrary;
  cachedStamp = stamp;
  cachedLibrary = decode(raw, legacy);
  return cachedLibrary;
}

function commitLibrary(library: ProjectLibrary) {
  const raw = JSON.stringify(library);
  localStorage.setItem(LIBRARY_KEY, raw);
  localStorage.removeItem(LEGACY_KEY);
  cachedStamp = `${raw}\n`;
  cachedLibrary = library;
  window.dispatchEvent(new Event("writable-save"));
  return library;
}

function subscribe(callback: () => void) {
  window.addEventListener("writable-save", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("writable-save", callback);
    window.removeEventListener("storage", callback);
  };
}

function activeProject(library: ProjectLibrary) {
  return library.projects.find((project) => project.id === library.activeId) ?? library.projects[0];
}

type ProjectContextValue = {
  project: Project;
  projects: Project[];
  saveError: string;
  update: (recipe: (project: Project) => Project) => void;
  replace: (project: Project) => void;
  openProject: (id: string) => void;
  createProject: () => void;
  /** Adds a filled-in example project and opens it. */
  createSampleProject: () => void;
  deleteProject: (id: string) => void;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const library = useSyncExternalStore(subscribe, readLibrary, () => SERVER_LIBRARY);
  const project = activeProject(library);
  const [saveError, setSaveError] = useState("");

  const save = useCallback((next: ProjectLibrary) => {
    try {
      commitLibrary(next);
      setSaveError("");
    } catch {
      setSaveError("This browser could not save. Copy your disclosure from the log if the project is large.");
    }
  }, []);

  const update = useCallback(
    (recipe: (project: Project) => Project) => {
      const current = readLibrary();
      const active = activeProject(current);
      const next = touch(recipe(active));
      next.id = active.id;
      save({
        activeId: current.activeId,
        projects: current.projects.map((item) => (item.id === active.id ? next : item)),
      });
    },
    [save],
  );

  const replace = useCallback(
    (nextProject: Project) => {
      const current = readLibrary();
      const active = activeProject(current);
      const next = touch({ ...normalizeProject(nextProject), id: active.id });
      save({
        activeId: current.activeId,
        projects: current.projects.map((item) => (item.id === active.id ? next : item)),
      });
    },
    [save],
  );

  const openProject = useCallback(
    (id: string) => {
      const current = readLibrary();
      if (!current.projects.some((item) => item.id === id) || current.activeId === id) return;
      save({ ...current, activeId: id });
    },
    [save],
  );

  const createProject = useCallback(() => {
    const current = readLibrary();
    const next = touch(emptyProject());
    save({ activeId: next.id, projects: [...current.projects, next] });
  }, [save]);

  const createSampleProject = useCallback(() => {
    const current = readLibrary();
    const next = touch(normalizeProject(sampleEssayProject()));
    save({ activeId: next.id, projects: [...current.projects, next] });
  }, [save]);

  const deleteProject = useCallback(
    (id: string) => {
      const current = readLibrary();
      const remaining = current.projects.filter((item) => item.id !== id);
      if (remaining.length === 0) {
        const fresh = { ...emptyProject(), updatedAt: new Date(0).toISOString() };
        save({ activeId: fresh.id, projects: [fresh] });
        return;
      }
      const activeId = current.activeId === id ? remaining[0].id : current.activeId;
      save({ activeId, projects: remaining });
    },
    [save],
  );

  return (
    <ProjectContext.Provider
      value={{
        project,
        projects: library.projects,
        saveError,
        update,
        replace,
        openProject,
        createProject,
        createSampleProject,
        deleteProject,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used inside ProjectProvider");
  return value;
}
