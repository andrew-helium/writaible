"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Link2, Move, X } from "lucide-react";
import { useProject } from "@/components/project-provider";
import { Button } from "@/components/ui/button";
import {
  MIND_NODE_H,
  MIND_NODE_W,
  areConnected,
  connectIdeas,
  mindConnections,
  removeConnection,
  removeIdea,
} from "@/lib/mind-map";
import { renderMap } from "@/lib/mind-picture";
import { trackPointer } from "@/lib/pointer";
import { createId } from "@/lib/text";
import type { MindLink, MindNode } from "@/lib/types";

interface MapState {
  nodes: MindNode[];
  links: MindLink[];
}

function nameOf(node: MindNode) {
  const text = node.text.trim().replace(/\s+/g, " ");
  if (!text) return "an empty idea";
  return `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;
}

export function MindMap({
  onUsePicture,
}: {
  onUsePicture: (src: string, alt: string, width: number, height: number) => void;
}) {
  const { project, update } = useProject();
  const board = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(project.mindNodes[0]?.id ?? null);
  // A card being dragged is drawn from here and saved once, when it is let go.
  const [moving, setMoving] = useState<{ id: string; x: number; y: number } | null>(null);
  // Connecting by click: the idea the connection starts from, until the writer picks the other one.
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  // Connecting by dragging: the line that follows the pointer.
  const [band, setBand] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const [notice, setNotice] = useState("");
  const draggedConnect = useRef(false);
  const pendingFocus = useRef<string | null>(null);

  // Put the cursor in an idea right after it is added.
  useEffect(() => {
    if (!pendingFocus.current) return;
    const field = document.getElementById(`mind-${pendingFocus.current}`);
    if (field) {
      field.focus();
      pendingFocus.current = null;
    }
  }, [project.mindNodes]);

  const nodes = project.mindNodes.map((node) => (moving && moving.id === node.id ? { ...node, x: moving.x, y: moving.y } : node));
  const links = project.mindLinks;
  const connections = mindConnections(nodes, links);
  const width = Math.max(960, ...nodes.map((node) => node.x + MIND_NODE_W + 80));
  const height = Math.max(544, ...nodes.map((node) => node.y + MIND_NODE_H + 80));
  const center = (node: MindNode) => ({ x: node.x + MIND_NODE_W / 2, y: node.y + MIND_NODE_H / 2 });

  function setMap(recipe: (map: MapState) => MapState) {
    update((current) => {
      const next = recipe({ nodes: current.mindNodes, links: current.mindLinks });
      return { ...current, mindNodes: next.nodes, mindLinks: next.links };
    });
  }

  function addNode(parentId: string | null) {
    const parent = project.mindNodes.find((node) => node.id === parentId);
    const id = createId("node");
    // Step down from the starting spot until no other idea is in the way.
    const taken = (x: number, y: number) =>
      project.mindNodes.some((other) => Math.abs(other.x - x) < MIND_NODE_W + 8 && Math.abs(other.y - y) < MIND_NODE_H + 8);
    const x = parent ? parent.x + MIND_NODE_W + 40 : 48;
    let y = parent ? parent.y : 48;
    while (taken(x, y)) y += MIND_NODE_H + 16;
    const node: MindNode = { id, text: "", x, y, parentId: parent ? parent.id : null };
    setMap((map) => ({ ...map, nodes: [...map.nodes, node] }));
    setSelected(id);
    setNotice("");
    pendingFocus.current = id;
  }

  function connect(from: string, to: string) {
    setConnectFrom(null);
    if (from === to) return;
    const a = project.mindNodes.find((node) => node.id === from);
    const b = project.mindNodes.find((node) => node.id === to);
    if (!a || !b) return;
    if (areConnected(project.mindNodes, project.mindLinks, from, to)) {
      setNotice(`${nameOf(a)} and ${nameOf(b)} are already connected.`);
      return;
    }
    const id = createId("link");
    setMap((map) => ({ ...map, links: connectIdeas(map.nodes, map.links, from, to, id) }));
    setNotice(`Connected ${nameOf(a)} and ${nameOf(b)}.`);
  }

  function pointOnBoard(at: { clientX: number; clientY: number }) {
    const element = board.current;
    if (!element) return { x: 0, y: 0 };
    const rect = element.getBoundingClientRect();
    return { x: at.clientX - rect.left + element.scrollLeft, y: at.clientY - rect.top + element.scrollTop };
  }

  function ideaAt(at: { clientX: number; clientY: number }) {
    const element = document.elementFromPoint(at.clientX, at.clientY)?.closest<HTMLElement>("[data-idea]");
    return element && board.current?.contains(element) ? (element.dataset.idea ?? null) : null;
  }

  function startMove(event: ReactPointerEvent, node: MindNode) {
    if (event.button !== 0) return;
    let latest = { x: node.x, y: node.y };
    trackPointer(
      event,
      "grabbing",
      (dx, dy) => {
        latest = { x: Math.max(8, Math.round(node.x + dx)), y: Math.max(8, Math.round(node.y + dy)) };
        setMoving({ id: node.id, ...latest });
      },
      () => {
        setMoving(null);
        if (latest.x === node.x && latest.y === node.y) return;
        setMap((map) => ({ ...map, nodes: map.nodes.map((item) => (item.id === node.id ? { ...item, ...latest } : item)) }));
      },
    );
  }

  function moveWithKeys(event: KeyboardEvent, node: MindNode) {
    const step = event.shiftKey ? 48 : 16;
    const by: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = by[event.key];
    if (!move) return;
    event.preventDefault();
    setMap((map) => ({
      ...map,
      nodes: map.nodes.map((item) =>
        item.id === node.id ? { ...item, x: Math.max(8, item.x + move[0]), y: Math.max(8, item.y + move[1]) } : item,
      ),
    }));
  }

  function startConnect(event: ReactPointerEvent, node: MindNode) {
    if (event.button !== 0) return;
    draggedConnect.current = false;
    trackPointer(
      event,
      "crosshair",
      (dx, dy, at) => {
        if (!draggedConnect.current && Math.hypot(dx, dy) < 6) return;
        draggedConnect.current = true;
        const over = ideaAt(at);
        setBand({ from: node.id, ...pointOnBoard(at), over: over === node.id ? null : over });
      },
      (at) => {
        setBand(null);
        if (!draggedConnect.current || !at) return;
        const target = ideaAt(at);
        if (target && target !== node.id) connect(node.id, target);
        // A drag that ends back on its own card would otherwise count as a click on Connect.
        window.setTimeout(() => {
          draggedConnect.current = false;
        }, 0);
      },
    );
  }

  function clickConnect(node: MindNode) {
    if (draggedConnect.current) {
      draggedConnect.current = false;
      return;
    }
    setNotice("");
    if (connectFrom === null) setConnectFrom(node.id);
    else if (connectFrom === node.id) setConnectFrom(null);
    else connect(connectFrom, node.id);
  }

  function addPicture() {
    const picture = renderMap(project.mindNodes, project.mindLinks);
    if (picture === "empty") setNotice("Write in at least one idea first.");
    else if (picture === "too-large") setNotice("The map is too large to add as a picture. Move the ideas closer together and try again.");
    else if (picture === "unsupported") setNotice("This browser could not draw the picture.");
    else {
      onUsePicture(picture.src, picture.alt, picture.width, picture.height);
      setNotice("Added the map to the document as a picture. Choose Document to see it.");
    }
  }

  const source = connectFrom ? project.mindNodes.find((node) => node.id === connectFrom) : undefined;
  const bandFrom = band ? nodes.find((node) => node.id === band.from) : undefined;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => addNode(selected)}>
          Add a connected idea
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => addNode(null)}>
          Add a separate idea
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={addPicture}>
          Add these ideas to the document
        </Button>
      </div>
      {/* Two lines are always kept for this message, so the map below does not jump when it changes. */}
      <p className="mb-3 line-clamp-2 h-10 text-sm leading-5 text-muted-foreground" role="status">
        {source
          ? `Choose the idea to connect ${nameOf(source)} to. Press Escape to cancel.`
          : notice || (project.mindNodes.length > 1 ? "To connect two ideas, drag from Connect on one to the other, or press Connect on each." : "")}
      </p>
      {project.mindNodes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-sm leading-6 text-muted-foreground">
          The map is empty. Add the thing that caught your attention, then branch the ideas you are deciding between.
        </div>
      ) : (
        <div
          ref={board}
          className="mind-board"
          data-connecting={source || band ? "true" : undefined}
          onKeyDown={(event) => {
            if (event.key === "Escape" && connectFrom) {
              event.stopPropagation();
              setConnectFrom(null);
            }
          }}
        >
          <div className="mind-canvas" style={{ width, height }}>
            <svg className="mind-lines" width={width} height={height} aria-hidden="true">
              {connections.map((item) => {
                const a = center(item.from);
                const b = center(item.to);
                return <line key={item.key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
              })}
              {band && bandFrom ? (
                <line className="is-band" x1={center(bandFrom).x} y1={center(bandFrom).y} x2={band.x} y2={band.y} />
              ) : null}
            </svg>
            {connections.map((item) => {
              const a = center(item.from);
              const b = center(item.to);
              return (
                <button
                  key={item.key}
                  type="button"
                  className="mind-cut"
                  style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}
                  aria-label={`Remove the connection between ${nameOf(item.from)} and ${nameOf(item.to)}`}
                  title="Remove this connection"
                  onClick={() => {
                    setMap((map) => removeConnection(map.nodes, map.links, item.key));
                    setNotice(`Removed the connection between ${nameOf(item.from)} and ${nameOf(item.to)}.`);
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              );
            })}
            {nodes.map((node) => {
              const isSource = connectFrom === node.id || band?.from === node.id;
              const isTarget = band?.over === node.id;
              const canTake = Boolean(connectFrom) && connectFrom !== node.id;
              return (
                <div
                  key={node.id}
                  className="mind-node"
                  data-idea={node.id}
                  data-source={isSource ? "true" : undefined}
                  data-target={isTarget ? "true" : undefined}
                  data-moving={moving?.id === node.id ? "true" : undefined}
                  style={{ left: node.x, top: node.y, width: MIND_NODE_W, height: MIND_NODE_H }}
                  onClick={() => {
                    if (connectFrom && connectFrom !== node.id) connect(connectFrom, node.id);
                  }}
                >
                  <div className="mind-node-bar">
                    <button
                      type="button"
                      className="mind-connect"
                      aria-pressed={connectFrom === node.id}
                      title="Drag to another idea, or press here and then on the other idea"
                      onPointerDown={(event) => startConnect(event, node)}
                      onClick={(event) => {
                        event.stopPropagation();
                        clickConnect(node);
                      }}
                    >
                      <Link2 aria-hidden="true" />
                      {connectFrom === node.id ? "Cancel" : canTake ? "Connect here" : "Connect"}
                    </button>
                    <button
                      type="button"
                      className="mind-move"
                      aria-label={`Move ${nameOf(node)}. Drag it, or use the arrow keys.`}
                      title="Drag to move"
                      onPointerDown={(event) => startMove(event, node)}
                      onKeyDown={(event) => moveWithKeys(event, node)}
                    >
                      <Move aria-hidden="true" />
                    </button>
                  </div>
                  <label className="sr-only" htmlFor={`mind-${node.id}`}>
                    Idea
                  </label>
                  <textarea
                    id={`mind-${node.id}`}
                    value={node.text}
                    placeholder={node.parentId ? "A connected idea" : "What caught your attention?"}
                    onFocus={() => setSelected(node.id)}
                    onChange={(event) =>
                      setMap((map) => ({
                        ...map,
                        nodes: map.nodes.map((item) => (item.id === node.id ? { ...item, text: event.target.value } : item)),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="mind-remove"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (connectFrom === node.id) setConnectFrom(null);
                      if (selected === node.id) setSelected(null);
                      setMap((map) => removeIdea(map.nodes, map.links, node.id));
                    }}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
