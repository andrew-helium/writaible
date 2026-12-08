"use client";

import { useRef, useState } from "react";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import { createId } from "@/lib/text";
import type { MindNode } from "@/lib/types";

export function MindMap({ onUseInDocument }: { onUseInDocument: (text: string) => void }) {
  const { project, update } = useProject();
  const board = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(project.mindNodes[0]?.id ?? null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  function setNodes(recipe: (nodes: MindNode[]) => MindNode[]) {
    update((current) => ({ ...current, mindNodes: recipe(current.mindNodes) }));
  }

  function addNode(parentId: string | null) {
    const parent = project.mindNodes.find((node) => node.id === parentId);
    const id = createId("node");
    const node: MindNode = {
      id,
      text: "",
        x: parent ? parent.x + 200 : 48,
        y: parent ? parent.y + 28 : 48,
      parentId,
    };
    setNodes((nodes) => [...nodes, node]);
    setSelected(id);
  }

  function lines() {
    return project.mindNodes.flatMap((node) => {
      if (!node.parentId) return [];
      const parent = project.mindNodes.find((item) => item.id === node.parentId);
      if (!parent) return [];
      return [`${parent.x + 88},${parent.y + 28} ${node.x + 88},${node.y + 28}`];
    });
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => addNode(selected)}>
          Add a connected idea
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => addNode(null)}>
          Add a separate idea
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const linesOfText = project.mindNodes.map((node) => `- ${node.text.trim() || "Untitled idea"}`);
            if (linesOfText.length) onUseInDocument(linesOfText.join("\n"));
          }}
        >
          Add these ideas to the document
        </Button>
      </div>
      {project.mindNodes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-sm leading-6 text-muted-foreground">
          The map is empty. Add the thing that caught your attention, then branch the ideas you are deciding between.
        </div>
      ) : (
        <div
          ref={board}
          className="mind-board"
          onPointerMove={(event) => {
            if (!drag.current || !board.current) return;
            const rect = board.current.getBoundingClientRect();
            const id = drag.current.id;
            const x = Math.max(8, event.clientX - rect.left - drag.current.dx + board.current.scrollLeft);
            const y = Math.max(8, event.clientY - rect.top - drag.current.dy + board.current.scrollTop);
            setNodes((nodes) => nodes.map((node) => (node.id === id ? { ...node, x, y } : node)));
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
        >
          <svg className="pointer-events-none absolute left-0 top-0 h-[34rem] w-[60rem]" aria-hidden="true">
            {lines().map((points) => (
              <polyline key={points} points={points} fill="none" stroke="currentColor" strokeWidth="1" opacity="0.35" />
            ))}
          </svg>
          {project.mindNodes.map((node) => (
            <div key={node.id} className="mind-node" style={{ left: node.x, top: node.y }}>
              <label className="sr-only" htmlFor={`mind-${node.id}`}>
                Idea
              </label>
              <textarea
                id={`mind-${node.id}`}
                rows={3}
                value={node.text}
                placeholder={node.parentId ? "A connected idea" : "What caught your attention?"}
                onFocus={() => setSelected(node.id)}
                onChange={(event) =>
                  setNodes((nodes) => nodes.map((item) => (item.id === node.id ? { ...item, text: event.target.value } : item)))
                }
              />
              <div className="mt-1 flex justify-between gap-2">
                <button
                  type="button"
                  className="kicker"
                  onPointerDown={(event) => {
                    const rect = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
                    drag.current = {
                      id: node.id,
                      dx: rect ? event.clientX - rect.left : 0,
                      dy: rect ? event.clientY - rect.top : 0,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                >
                  Drag
                </button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                  onClick={() => {
                    setNodes((nodes) =>
                      nodes
                        .filter((item) => item.id !== node.id)
                        .map((item) => (item.parentId === node.id ? { ...item, parentId: node.parentId } : item)),
                    );
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
