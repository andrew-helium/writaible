"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type MouseEvent } from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  Underline,
  Undo2,
  Unlink,
} from "lucide-react";
import { plainText, sanitizeHtml, toEditorHtml } from "@/lib/rich-text";
import { escapeHtml, safeHttpUrl } from "@/lib/text";

const FONTS = [
  ["Georgia, serif", "Georgia"],
  ["Times New Roman, Times, serif", "Times"],
  ["Arial, Helvetica, sans-serif", "Arial"],
  ["Segoe UI, sans-serif", "Segoe"],
  ["Courier New, Courier, monospace", "Courier"],
] as const;

const SIZES = ["12", "14", "16", "18", "20", "24", "28", "36"];

export function PaperEditor({
  id,
  label,
  value,
  onChange,
  onSelect,
  highlight,
  placeholder,
  compact,
}: {
  id: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  onSelect?: (selection: string) => void;
  highlight?: string;
  placeholder?: string;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef(value);
  const readOnly = !onChange;
  const [empty, setEmpty] = useState(!plainText(value).trim());
  // The last selection inside this editor. Dropdowns and color pickers take focus
  // when they open, so toolbar actions put this selection back before applying.
  const lastRange = useRef<Range | null>(null);

  useEffect(() => {
    function track() {
      const element = ref.current;
      const selection = window.getSelection();
      if (!element || !selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      if (element.contains(range.commonAncestorContainer)) lastRange.current = range.cloneRange();
    }
    document.addEventListener("selectionchange", track);
    return () => document.removeEventListener("selectionchange", track);
  }, []);

  function restoreSelection() {
    const element = ref.current;
    if (!element) return;
    const selection = window.getSelection();
    const current = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const inside = current !== null && element.contains(current.commonAncestorContainer);
    element.focus();
    // A selection already in the editor is the one to use; only fall back to the saved one.
    if (inside) return;
    const range = lastRange.current;
    if (!range || !selection || !element.contains(range.commonAncestorContainer)) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const focused = element === document.activeElement || element.contains(document.activeElement);
    if (focused && saved.current === value) {
      paintMark(element, highlight ?? "");
      return;
    }
    if (saved.current === value && element.innerHTML) {
      paintMark(element, highlight ?? "");
      return;
    }
    element.innerHTML = toEditorHtml(value);
    saved.current = value;
    setEmpty(!plainText(value).trim());
    paintMark(element, highlight ?? "");
  }, [value, highlight]);

  function publish() {
    const element = ref.current;
    if (!element || !onChange) return;
    const html = sanitizeHtml(withoutMarks(element));
    saved.current = html;
    setEmpty(!plainText(html).trim());
    onChange(html);
  }

  function reportSelection() {
    const selected = window.getSelection()?.toString() ?? "";
    onSelect?.(selected);
  }

  function run(command: string, commandValue?: string) {
    const element = ref.current;
    if (!element || readOnly) return;
    restoreSelection();
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand(command, false, commandValue);
    publish();
  }

  function setFontSize(px: string) {
    const element = ref.current;
    if (!element || readOnly || !px) return;
    restoreSelection();
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand("fontSize", false, "7");
    element.querySelectorAll("font[size='7'], span").forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      const size = node.style.fontSize;
      const tagged = node.tagName === "FONT" && node.getAttribute("size") === "7";
      if (!tagged && size !== "xxx-large") return;
      node.style.fontSize = `${px}px`;
      node.removeAttribute("size");
    });
    publish();
  }

  function setLineHeight(height: string) {
    const element = ref.current;
    if (!element || readOnly || !height) return;
    restoreSelection();
    const anchor = window.getSelection()?.anchorNode;
    if (!anchor || !element.contains(anchor)) return;
    const start = anchor instanceof HTMLElement ? anchor : anchor.parentElement;
    const block = start?.closest("p, div, li, h1, h2, h3, blockquote, td, th");
    if (block instanceof HTMLElement && element.contains(block)) {
      block.style.lineHeight = height;
      publish();
    }
  }

  function addLink() {
    const raw = window.prompt("Link address");
    if (!raw) return;
    const safe = safeHttpUrl(raw.trim());
    if (!safe) return;
    run("createLink", safe);
  }

  function insertTable() {
    const element = ref.current;
    if (!element || readOnly) return;
    restoreSelection();
    const cells = "<td><br></td><td><br></td><td><br></td>";
    const html = `<table><tbody><tr>${cells}</tr><tr>${cells}</tr><tr>${cells}</tr></tbody></table><p><br></p>`;
    document.execCommand("insertHTML", false, html);
    publish();
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (readOnly) return;
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    const text = event.clipboardData.getData("text/plain");
    const safe = html ? sanitizeHtml(html) : escapeHtml(text).replace(/\n/g, "<br>");
    document.execCommand("insertHTML", false, safe);
    publish();
  }

  return (
    <div className="paper-frame">
      {readOnly ? null : (
        <div className="format-bar" role="toolbar" aria-label={`Formatting for ${label}`}>
          <button type="button" className="format-button" aria-label="Undo" onMouseDown={keepSelection} onClick={() => run("undo")}>
            <Undo2 aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Redo" onMouseDown={keepSelection} onClick={() => run("redo")}>
            <Redo2 aria-hidden="true" />
          </button>
          <select className="format-select" aria-label="Font" defaultValue="" onChange={(event) => { run("fontName", event.target.value); event.currentTarget.value = ""; }}>
            <option value="" disabled>Font</option>
            {FONTS.map(([value, name]) => (
              <option key={name} value={value}>{name}</option>
            ))}
          </select>
          <select className="format-select" aria-label="Font size" defaultValue="" onChange={(event) => { setFontSize(event.target.value); event.currentTarget.value = ""; }}>
            <option value="" disabled>Size</option>
            {SIZES.map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <select className="format-select" aria-label="Style" defaultValue="" onChange={(event) => { run("formatBlock", event.target.value); event.currentTarget.value = ""; }}>
            <option value="" disabled>Style</option>
            <option value="<p>">Paragraph</option>
            <option value="<h1>">Heading 1</option>
            <option value="<h2>">Heading 2</option>
            <option value="<h3>">Heading 3</option>
            <option value="<blockquote>">Quote</option>
          </select>
          <button type="button" className="format-button" aria-label="Bold" onMouseDown={keepSelection} onClick={() => run("bold")}>
            <Bold aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Italic" onMouseDown={keepSelection} onClick={() => run("italic")}>
            <Italic aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Underline" onMouseDown={keepSelection} onClick={() => run("underline")}>
            <Underline aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Strikethrough" onMouseDown={keepSelection} onClick={() => run("strikeThrough")}>
            <Strikethrough aria-hidden="true" />
          </button>
          <label className="format-color" title="Text color">
            <span className="sr-only">Text color</span>
            <input type="color" aria-label="Text color" defaultValue="#1c2b24" onChange={(event) => run("foreColor", event.target.value)} />
          </label>
          <label className="format-color" title="Highlight color">
            <span className="sr-only">Highlight color</span>
            <input type="color" aria-label="Highlight color" defaultValue="#fff3a3" onChange={(event) => run("hiliteColor", event.target.value)} />
          </label>
          <button type="button" className="format-button" aria-label="Superscript" onMouseDown={keepSelection} onClick={() => run("superscript")}>
            <Superscript aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Subscript" onMouseDown={keepSelection} onClick={() => run("subscript")}>
            <Subscript aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Align left" onMouseDown={keepSelection} onClick={() => run("justifyLeft")}>
            <AlignLeft aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Align center" onMouseDown={keepSelection} onClick={() => run("justifyCenter")}>
            <AlignCenter aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Align right" onMouseDown={keepSelection} onClick={() => run("justifyRight")}>
            <AlignRight aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Justify" onMouseDown={keepSelection} onClick={() => run("justifyFull")}>
            <AlignJustify aria-hidden="true" />
          </button>
          <select className="format-select" aria-label="Line spacing" defaultValue="" onChange={(event) => { setLineHeight(event.target.value); event.currentTarget.value = ""; }}>
            <option value="" disabled>Spacing</option>
            <option value="1">1.0</option>
            <option value="1.15">1.15</option>
            <option value="1.5">1.5</option>
            <option value="2">2.0</option>
          </select>
          <button type="button" className="format-button" aria-label="Bulleted list" onMouseDown={keepSelection} onClick={() => run("insertUnorderedList")}>
            <List aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Numbered list" onMouseDown={keepSelection} onClick={() => run("insertOrderedList")}>
            <ListOrdered aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Decrease indent" onMouseDown={keepSelection} onClick={() => run("outdent")}>
            <IndentDecrease aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Increase indent" onMouseDown={keepSelection} onClick={() => run("indent")}>
            <IndentIncrease aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Insert link" onMouseDown={keepSelection} onClick={addLink}>
            <Link2 aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Remove link" onMouseDown={keepSelection} onClick={() => run("unlink")}>
            <Unlink aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Insert table" onMouseDown={keepSelection} onClick={insertTable}>
            <Table aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Horizontal line" onMouseDown={keepSelection} onClick={() => run("insertHorizontalRule")}>
            <Minus aria-hidden="true" />
          </button>
          <button type="button" className="format-button" aria-label="Clear formatting" onMouseDown={keepSelection} onClick={() => { run("removeFormat"); run("formatBlock", "<p>"); }}>
            <RemoveFormatting aria-hidden="true" />
          </button>
        </div>
      )}
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <div
        ref={ref}
        id={id}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-describedby={highlight ? `${id}-highlight` : undefined}
        contentEditable={!readOnly}
        spellCheck
        data-placeholder={placeholder}
        data-empty={empty ? "true" : "false"}
        className={compact ? "paper-input is-compact" : "paper-input"}
        onInput={publish}
        onPaste={onPaste}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          if (event.dataTransfer.files.length) event.preventDefault();
        }}
        onKeyUp={reportSelection}
        onMouseUp={reportSelection}
      />
      {highlight ? (
        <p className="sr-only" id={`${id}-highlight`}>
          The tutor is pointing at: {highlight}
        </p>
      ) : null}
    </div>
  );
}

function keepSelection(event: MouseEvent) {
  event.preventDefault();
}

function withoutMarks(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("mark.tutor-mark").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  });
  return copy.innerHTML;
}

function paintMark(root: HTMLElement, phrase: string) {
  root.querySelectorAll("mark.tutor-mark").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });
  const needle = phrase.trim();
  if (!needle) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const parts: { node: Text; start: number }[] = [];
  let full = "";
  let current = walker.nextNode();
  while (current) {
    const node = current as Text;
    parts.push({ node, start: full.length });
    full += node.data;
    current = walker.nextNode();
  }
  const index = full.indexOf(needle);
  if (index < 0) return;
  const end = index + needle.length;
  const slices: { node: Text; from: number; to: number }[] = [];
  for (const part of parts) {
    const nodeEnd = part.start + part.node.data.length;
    if (nodeEnd <= index || part.start >= end) continue;
    slices.push({
      node: part.node,
      from: Math.max(0, index - part.start),
      to: Math.min(part.node.data.length, end - part.start),
    });
  }
  for (let i = slices.length - 1; i >= 0; i -= 1) {
    const slice = slices[i];
    const range = document.createRange();
    range.setStart(slice.node, slice.from);
    range.setEnd(slice.node, slice.to);
    const mark = document.createElement("mark");
    mark.className = "tutor-mark";
    range.surroundContents(mark);
  }
}
