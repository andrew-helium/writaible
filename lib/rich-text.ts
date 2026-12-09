import { escapeHtml, safeHttpUrl } from "@/lib/text";

const ALLOWED = new Set([
  "p",
  "div",
  "br",
  "span",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "blockquote",
  "a",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "font",
]);

const STYLE_PROPS = new Set([
  "color",
  "background-color",
  "font-size",
  "font-family",
  "text-align",
  "line-height",
  "font-weight",
  "font-style",
  "text-decoration",
  "text-decoration-line",
  "vertical-align",
  "margin",
  "margin-left",
  "padding",
  "padding-left",
  "border",
  "text-indent",
  "white-space",
]);

// Values these properties may take. Superscript and subscript use vertical-align;
// Increase indent uses margin, padding, and border on a blockquote.
const STYLE_VALUES: Record<string, RegExp> = {
  "vertical-align": /^(super|sub|baseline)$/i,
  margin: /^(0|-?\d+(\.\d+)?(px|em|rem)?)(\s+(0|-?\d+(\.\d+)?(px|em|rem)?)){0,3}$/i,
  "margin-left": /^(0|\d+(\.\d+)?(px|em|rem))$/i,
  padding: /^(0|\d+(\.\d+)?(px|em|rem)?)(\s+(0|\d+(\.\d+)?(px|em|rem)?)){0,3}$/i,
  "padding-left": /^(0|\d+(\.\d+)?(px|em|rem))$/i,
  border: /^none$/i,
  // A first-line paragraph indent, and a typed tab that keeps its width.
  "text-indent": /^(0|\d+(\.\d+)?(px|em|rem|in|pt))$/i,
  "white-space": /^(pre|pre-wrap)$/i,
};

const PICTURE_SRC = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
/** The largest picture, in characters, the page will keep. Projects are saved in the browser, which has little room. */
export const PICTURE_LIMIT = 900_000;

export function looksLikeHtml(value: string) {
  return /<\/?[a-z][^>]*>/i.test(value);
}

export function plainText(value: string) {
  if (!value || !looksLikeHtml(value)) return value;
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n");
}

function filterStyle(style: string) {
  return style
    .split(";")
    .map((part) => {
      const splitAt = part.indexOf(":");
      if (splitAt < 0) return "";
      const prop = part.slice(0, splitAt).trim().toLowerCase();
      const raw = part.slice(splitAt + 1).trim();
      if (!STYLE_PROPS.has(prop) || !raw) return "";
      if (/url\(|expression\(|javascript:|<|>/i.test(raw)) return "";
      if (STYLE_VALUES[prop] && !STYLE_VALUES[prop].test(raw)) return "";
      return `${prop}: ${raw}`;
    })
    .filter(Boolean)
    .join("; ");
}

export function sanitizeHtml(html: string) {
  if (!html) return "";
  if (typeof document === "undefined") return plainText(html);
  const template = document.createElement("template");
  template.innerHTML = html;
  const clean = (node: ParentNode) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === "img") {
        // Only pictures the app made itself (the mind map) are kept: an image held in the page, never a web address.
        const src = el.getAttribute("src") ?? "";
        if (!PICTURE_SRC.test(src) || src.length > PICTURE_LIMIT) {
          el.remove();
          continue;
        }
        for (const attr of [...el.attributes]) {
          const name = attr.name.toLowerCase();
          if (name === "src" || name === "alt") continue;
          if ((name === "width" || name === "height") && /^\d{1,4}$/.test(attr.value)) continue;
          el.removeAttribute(attr.name);
        }
        continue;
      }
      if (tag === "script" || tag === "style" || tag === "iframe" || tag === "object" || tag === "svg" || tag === "canvas" || tag === "video" || tag === "audio" || tag === "figure") {
        el.remove();
        continue;
      }
      if (!ALLOWED.has(tag)) {
        clean(el);
        const parent = el.parentNode;
        while (el.firstChild) parent?.insertBefore(el.firstChild, el);
        el.remove();
        continue;
      }
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "src" || name === "srcdoc") {
          el.removeAttribute(attr.name);
          continue;
        }
        if (tag === "a" && name === "rel") continue;
        if (tag === "a" && name === "href") {
          const safe = safeHttpUrl(attr.value);
          if (!safe) el.removeAttribute(attr.name);
          else {
            el.setAttribute("href", safe);
            el.setAttribute("rel", "noreferrer");
          }
          continue;
        }
        if (name === "style") {
          const filtered = filterStyle(attr.value);
          if (filtered) el.setAttribute("style", filtered);
          else el.removeAttribute(attr.name);
          continue;
        }
        if (tag === "font" && (name === "color" || name === "face" || name === "size")) continue;
        if ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan")) {
          if (/^\d{1,2}$/.test(attr.value)) continue;
        }
        el.removeAttribute(attr.name);
      }
      clean(el);
    }
  };
  clean(template.content);
  return template.innerHTML;
}

export function toEditorHtml(value: string) {
  if (!value) return "";
  if (looksLikeHtml(value)) return sanitizeHtml(value);
  return value
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export interface PagePiece {
  kind: "text" | "picture";
  /** The words of a text piece, or the address of a picture. */
  value: string;
  alt: string;
}

/** Splits a page into its words and the pictures the app put in it, in order, for showing it read-only. */
export function pagePieces(html: string): PagePiece[] {
  const pieces: PagePiece[] = [];
  for (const part of html.split(/(<img\b[^>]*>)/i)) {
    if (/^<img\b/i.test(part)) {
      const src = /\bsrc="([^"]*)"/i.exec(part)?.[1] ?? "";
      if (!PICTURE_SRC.test(src) || src.length > PICTURE_LIMIT) continue;
      const alt = (/\balt="([^"]*)"/i.exec(part)?.[1] ?? "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&");
      pieces.push({ kind: "picture", value: src, alt });
    } else {
      const text = plainText(part).trim();
      if (text) pieces.push({ kind: "text", value: text, alt: "" });
    }
  }
  return pieces;
}

/** Adds a picture the app made to the end of a page. */
export function appendPicture(htmlOrText: string, src: string, alt: string, width: number, height: number) {
  const picture = `<p><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${Math.round(width)}" height="${Math.round(height)}"></p>`;
  return `${toEditorHtml(htmlOrText)}${picture}`;
}

export function appendParagraph(htmlOrText: string, text: string) {
  const addition = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
  if (!htmlOrText.trim()) return addition;
  if (looksLikeHtml(htmlOrText)) return `${htmlOrText}${addition}`;
  return toEditorHtml(`${htmlOrText.trim()}\n\n${text}`);
}
