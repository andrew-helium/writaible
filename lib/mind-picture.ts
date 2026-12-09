import { PICTURE_CARD_PAD, PICTURE_LINE_HEIGHT, layoutPicture, type MapPicture } from "@/lib/mind-map";
import { PICTURE_LIMIT } from "@/lib/rich-text";
import type { MindLink, MindNode } from "@/lib/types";

export interface RenderedMap {
  src: string;
  alt: string;
  width: number;
  height: number;
}

function draw(plan: MapPicture, scale: number, font: string) {
  const canvas = document.createElement("canvas");
  canvas.width = plan.width * scale;
  canvas.height = plan.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, plan.width, plan.height);
  ctx.strokeStyle = "#8f9993";
  ctx.lineWidth = 1.5;
  for (const line of plan.lines) {
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    ctx.lineTo(line.x2, line.y2);
    ctx.stroke();
  }
  ctx.font = font;
  ctx.textBaseline = "middle";
  for (const card of plan.cards) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(card.x, card.y, card.width, card.height, 12);
    else ctx.rect(card.x, card.y, card.width, card.height);
    ctx.fillStyle = "#fbf9f4";
    ctx.fill();
    ctx.strokeStyle = "#c5ccc6";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#1d2622";
    const top = card.y + (card.height - card.lines.length * PICTURE_LINE_HEIGHT) / 2;
    card.lines.forEach((line, index) => {
      ctx.fillText(line, card.x + PICTURE_CARD_PAD, top + index * PICTURE_LINE_HEIGHT + PICTURE_LINE_HEIGHT / 2);
    });
  }
  return canvas.toDataURL("image/png");
}

/**
 * Draws the mind map as a picture, in the browser. Returns "empty" when no idea has words in it,
 * "too-large" when the picture would not fit in a saved project, and "unsupported" when the
 * browser cannot draw.
 */
export function renderMap(nodes: MindNode[], links: MindLink[]): RenderedMap | "empty" | "too-large" | "unsupported" {
  if (typeof document === "undefined") return "unsupported";
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return "unsupported";
  const serif = getComputedStyle(document.body).getPropertyValue("--font-serif").trim();
  const font = `15px ${serif || "Georgia, serif"}`;
  probe.font = font;
  const plan = layoutPicture(nodes, links, (piece) => probe.measureText(piece).width);
  if (!plan) return "empty";
  // Drawn at double size so it stays sharp, unless that would make a very large picture.
  let src = plan.width * plan.height <= 700_000 ? draw(plan, 2, font) : "";
  if (!src || src.length > PICTURE_LIMIT) src = draw(plan, 1, font);
  if (!src) return "unsupported";
  if (src.length > PICTURE_LIMIT) return "too-large";
  const ideas = nodes.map((node) => node.text.trim().replace(/\s+/g, " ")).filter(Boolean).join("; ");
  return { src, alt: `Mind map: ${ideas.length > 300 ? `${ideas.slice(0, 300)}…` : ideas}`, width: plan.width, height: plan.height };
}
