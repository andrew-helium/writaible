"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import { emptyProject, normalizeProject } from "@/lib/project-data";
import type { Project } from "@/lib/types";
import { reconcileOrder } from "@/lib/workflow";

const STORAGE_KEY = "writable-project-v1";
const SERVER_PROJECT = emptyProject();

let cachedRaw = "";
let cachedProject: Project = SERVER_PROJECT;

function readProject() {
  if (typeof window === "undefined") return SERVER_PROJECT;
  const raw = localStorage.getItem(STORAGE_KEY) ?? "";
  if (raw === cachedRaw) return cachedProject;
  cachedRaw = raw;
  if (!raw) {
    cachedProject = SERVER_PROJECT;
    return cachedProject;
  }
  try {
    cachedProject = normalizeProject(JSON.parse(raw));
  } catch {
    cachedProject = SERVER_PROJECT;
  }
  return cachedProject;
}

function commit(project: Project) {
  const next: Project = {
    ...project,
    customOrder: reconcileOrder(project.customOrder, project.sections),
    updatedAt: new Date().toISOString(),
  };
  const raw = JSON.stringify(next);
  localStorage.setItem(STORAGE_KEY, raw);
  cachedRaw = raw;
  cachedProject = next;
  window.dispatchEvent(new Event("writable-save"));
  return next;
}

function subscribe(callback: () => void) {
  window.addEventListener("writable-save", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("writable-save", callback);
    window.removeEventListener("storage", callback);
  };
}

type ProjectContextValue = {
  project: Project;
  saveError: string;
  update: (recipe: (project: Project) => Project) => void;
  replace: (project: Project) => void;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const project = useSyncExternalStore(subscribe, readProject, () => SERVER_PROJECT);
  const [saveError, setSaveError] = useState("");

  const update = useCallback((recipe: (project: Project) => Project) => {
    try {
      commit(recipe(readProject()));
      setSaveError("");
    } catch {
      setSaveError("This browser could not save. Copy your disclosure from the log if the project is large.");
    }
  }, []);

  const replace = useCallback((next: Project) => {
    try {
      commit(normalizeProject(next));
      setSaveError("");
    } catch {
      setSaveError("This browser could not save the project.");
    }
  }, []);

  return (
    <ProjectContext.Provider value={{ project, saveError, update, replace }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used inside ProjectProvider");
  return value;
}
