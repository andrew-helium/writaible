"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  FileUp,
  Highlighter,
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
import { ImportDocument, type ImportMode } from "@/components/import-document";
import { plainText, sanitizeHtml, toEditorHtml } from "@/lib/rich-text";
import { escapeHtml, safeHttpUrl } from "@/lib/text";

const FONTS = [
  ["Arial, Helvetica, sans-serif", "Arial"],
  ["Courier New, Courier, monospace", "Courier New"],
  ["Georgia, serif", "Georgia"],
  ["Times New Roman, Times, serif", "Times New Roman"],
  ["Verdana, Geneva, sans-serif", "Verdana"],
] as const;

const SIZES = ["12", "14", "16", "18", "20", "24", "28", "36"];

const STYLES = [
  ["p", "Paragraph"],
  ["h1", "Heading 1"],
  ["h2", "Heading 2"],
  ["h3", "Heading 3"],
  ["blockquote", "Quote"],
] as const;

const HIGHLIGHTS = [
  ["#fff3a3", "Yellow"],
  ["#c8f0c8", "Green"],
  ["#cfe4ff", "Blue"],
  ["#ffd3e4", "Pink"],
  ["#ffdcb0", "Orange"],
  ["#e3d5ff", "Purple"],
] as const;

const TEXT_COLORS = [
  ["#b42318", "Red"],
  ["#b54708", "Orange"],
  ["#1a7f4b", "Green"],
  ["#1d4ed8", "Blue"],
  ["#6d28d9", "Purple"],
  ["#667085", "Gray"],
] as const;

const BLOCKS = "p, h1, h2, h3, blockquote, li, div, td, th";
const FIRST_LINE_INDENT = "0.5in";

interface Format {
  block: string;
  font: string;
  size: string;
  align: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  sup: boolean;
  sub: boolean;
  bullets: boolean;
  numbers: boolean;
}

const PLAIN: Format = {
  block: "p",
  font: "",
  size: "",
  align: "left",
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  sup: false,
  sub: false,
  bullets: false,
  numbers: false,
};

function commandState(command: string) {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
}

/** Reads the formatting at the start of the selection, so the toolbar can show it. */
function readFormat(root: HTMLElement): Format | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const node = range.startContainer;
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return null;
  const style = window.getComputedStyle(element);
  const family = style.fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  const size = String(Math.round(parseFloat(style.fontSize)));
  const block = element.closest("h1, h2, h3, blockquote");
  const align = style.textAlign;
  return {
    block: block && root.contains(block) && block !== root ? block.tagName.toLowerCase() : "p",
    font: FONTS.find(([value]) => value.split(",")[0].toLowerCase() === family)?.[0] ?? "",
    size: SIZES.includes(size) ? size : "",
    align: align === "center" || align === "right" || align === "justify" ? align : "left",
    bold: commandState("bold"),
    italic: commandState("italic"),
    underline: commandState("underline"),
    strike: commandState("strikeThrough"),
    sup: commandState("superscript"),
    sub: commandState("subscript"),
    bullets: commandState("insertUnorderedList"),
    numbers: commandState("insertOrderedList"),
  };
}

function sameFormat(a: Format, b: Format) {
  return (Object.keys(a) as (keyof Format)[]).every((key) => a[key] === b[key]);
}

function isMac() {
  return /Mac|iPhone|iPad/.test(navigator.platform);
}

function noSubscribe() {
  return () => {};
}

function Tool({
  label,
  keys,
  active,
  onClick,
  children,
}: {
  label: string;
  keys?: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="format-button"
      aria-label={label}
      aria-pressed={active}
      title={keys ? `${label} (${keys})` : label}
      onMouseDown={keepSelection}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ColorMenu({
  label,
  noneLabel,
  colors,
  icon,
  onPick,
}: {
  label: string;
  noneLabel: string;
  colors: readonly (readonly [string, string])[];
  icon: ReactNode;
  onPick: (color: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const [alignRight, setAlignRight] = useState(false);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const pick = (color: string | null) => {
    onPick(color);
    setOpen(false);
  };

  return (
    <div className="format-menu" ref={wrap}>
      <button
        type="button"
        className="format-button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        title={label}
        onMouseDown={keepSelection}
        onClick={(event) => {
          // Near the right edge the menu opens leftward so it stays on the page.
          setAlignRight(event.currentTarget.getBoundingClientRect().left + 190 > window.innerWidth);
          setOpen((value) => !value);
        }}
      >
        {icon}
      </button>
      {open ? (
        <div className={alignRight ? "format-popover is-right" : "format-popover"} role="group" aria-label={label}>
          <button type="button" className="format-none" onMouseDown={keepSelection} onClick={() => pick(null)}>
            <span aria-hidden="true" className="format-swatch is-none" />
            {noneLabel}
          </button>
          <div className="format-swatches">
            {colors.map(([value, name]) => (
              <button
                key={value}
                type="button"
                className="format-swatch"
                style={{ background: value }}
                aria-label={name}
                title={name}
                onMouseDown={keepSelection}
                onClick={() => pick(value)}
              />
            ))}
          </div>
          <label className="format-custom">
            Other color
            <input type="color" aria-label={`${label}: other color`} onChange={(event) => pick(event.target.value)} />
          </label>
        </div>
      ) : null}
    </div>
  );
}

export function PaperEditor({
  id,
  label,
  value,
  onChange,
  onSelect,
  highlights,
  numbered = false,
  focusPoint = null,
  placeholder,
  compact,
}: {
  id: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  onSelect?: (selection: string) => void;
  /** Phrases the tutor is pointing at. Each one found in the page is marked. */
  highlights?: string[];
  /** Shows each mark's place in the list as a small number, to match the tutor's list. */
  numbered?: boolean;
  /** The mark to bring into view and set apart. `tick` changes each time it is asked for. */
  focusPoint?: { index: number; tick: number } | null;
  placeholder?: string;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef(value);
  const readOnly = !onChange;
  const [empty, setEmpty] = useState(!plainText(value).trim());
  const [format, setFormat] = useState<Format>(PLAIN);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const mac = useSyncExternalStore(noSubscribe, isMac, () => false);
  // The last selection made while the editor had focus. Menus, color pickers, and the link
  // field take focus when they open, so toolbar actions put this selection back first.
  const lastRange = useRef<Range | null>(null);
  // A size picked with nothing selected applies to what is typed next.
  const pendingSize = useRef("");
  // Escape, then Tab, leaves the editor, since Tab alone indents.
  const leaveOnTab = useRef(false);

  const mod = mac ? "⌘" : "Ctrl+";
  const shift = mac ? "⇧" : "Shift+";
  const alt = mac ? "⌥" : "Alt+";

  function refresh() {
    const element = ref.current;
    const next = element ? readFormat(element) : null;
    if (next) setFormat((current) => (sameFormat(current, next) ? current : next));
  }

  useEffect(() => {
    function track() {
      const element = ref.current;
      const selection = window.getSelection();
      if (!element || document.activeElement !== element || !selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      if (!element.contains(range.commonAncestorContainer)) return;
      lastRange.current = range.cloneRange();
      const next = readFormat(element);
      if (next) setFormat((current) => (sameFormat(current, next) ? current : next));
    }
    document.addEventListener("selectionchange", track);
    return () => document.removeEventListener("selectionchange", track);
  }, []);

  function restoreSelection() {
    const element = ref.current;
    if (!element) return;
    const wasFocused = document.activeElement === element;
    const selection = window.getSelection();
    const current = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const inside = current !== null && element.contains(current.commonAncestorContainer);
    element.focus();
    // While the editor has focus its own selection is the one to use. After a menu or a
    // field took focus, go back to the selection the writer left.
    if (inside && wasFocused) return;
    const range = lastRange.current;
    if (!range || !selection || !element.contains(range.commonAncestorContainer)) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const markKey = (highlights ?? []).join("\u0000");

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const phrases = markKey ? markKey.split("\u0000") : [];
    const focused = element === document.activeElement || element.contains(document.activeElement);
    if (focused && saved.current === value) {
      paintMarks(element, phrases, numbered);
      return;
    }
    if (saved.current === value && element.innerHTML) {
      paintMarks(element, phrases, numbered);
      return;
    }
    element.innerHTML = toEditorHtml(value);
    saved.current = value;
    setEmpty(!plainText(value).trim());
    paintMarks(element, phrases, numbered);
  }, [value, markKey, numbered]);

  const focusIndex = focusPoint?.index ?? null;
  const focusTick = focusPoint?.tick ?? 0;
  useEffect(() => {
    if (focusIndex === null) return;
    const mark = ref.current?.querySelector(`mark.tutor-mark[data-i="${focusIndex}"]`);
    mark?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusIndex, focusTick]);

  function publish() {
    const element = ref.current;
    if (!element || !onChange) return;
    applyPendingSize(element, pendingSize.current);
    liftBlocks(element);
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
    refresh();
  }

  function setBlock(tag: string) {
    const element = ref.current;
    if (!element || readOnly) return;
    restoreSelection();
    // Chrome leaves a paragraph inside its quote, so take the quote away first.
    if (tag !== "blockquote") {
      for (const block of selectedBlocks(element)) {
        const quote = block.closest("blockquote");
        if (!quote || !element.contains(quote)) continue;
        const selection = window.getSelection();
        const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
        while (quote.firstChild) quote.parentNode?.insertBefore(quote.firstChild, quote);
        quote.remove();
        if (range && selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    }
    document.execCommand("formatBlock", false, `<${tag}>`);
    publish();
    refresh();
  }

  function setFontSize(px: string) {
    const element = ref.current;
    if (!element || readOnly || !px) return;
    restoreSelection();
    pendingSize.current = px;
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand("fontSize", false, "7");
    publish();
    refresh();
  }

  /** The paragraphs, headings, and list items the selection touches. */
  function blocksInSelection() {
    const element = ref.current;
    if (!element) return [];
    let blocks = selectedBlocks(element);
    if (blocks.length === 0) {
      // Text typed straight onto an empty page has no paragraph around it yet.
      document.execCommand("formatBlock", false, "<p>");
      blocks = selectedBlocks(element);
    }
    return blocks;
  }

  function setLineHeight(height: string) {
    const element = ref.current;
    if (!element || readOnly || !height) return;
    restoreSelection();
    for (const block of blocksInSelection()) block.style.lineHeight = height;
    publish();
  }

  function setFirstLineIndent(on: boolean) {
    const element = ref.current;
    if (!element || readOnly) return;
    for (const block of blocksInSelection()) {
      block.style.textIndent = on ? FIRST_LINE_INDENT : "";
      if (!block.getAttribute("style")) block.removeAttribute("style");
    }
    publish();
  }

  function openLink() {
    setLinkValue("");
    setLinkError("");
    setLinkOpen(true);
  }

  function addLink() {
    const raw = linkValue.trim();
    const safe = safeHttpUrl(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (!raw || !safe) {
      setLinkError("Enter a web address, such as https://example.edu.");
      return;
    }
    setLinkOpen(false);
    restoreSelection();
    const selection = window.getSelection();
    if (selection && selection.isCollapsed) {
      // With nothing selected, the address itself becomes the linked text.
      document.execCommand("insertText", false, raw);
      const node = selection.focusNode;
      if (node instanceof Text && selection.focusOffset >= raw.length) {
        selection.setBaseAndExtent(node, selection.focusOffset - raw.length, node, selection.focusOffset);
      }
    }
    run("createLink", safe);
    window.getSelection()?.collapseToEnd();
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

  function importDocument(html: string, mode: ImportMode) {
    const element = ref.current;
    if (!element || readOnly) return;
    const safe = sanitizeHtml(html);
    if (mode === "replace") element.innerHTML = safe;
    else element.insertAdjacentHTML("beforeend", safe);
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

  function onTab(event: KeyboardEvent<HTMLDivElement>) {
    const element = ref.current;
    const selection = window.getSelection();
    if (!element || !selection || selection.rangeCount === 0) return;
    if (leaveOnTab.current) {
      leaveOnTab.current = false;
      return;
    }
    const range = selection.getRangeAt(0);
    const start = range.startContainer instanceof HTMLElement ? range.startContainer : range.startContainer.parentElement;
    const cell = start?.closest("td, th");
    const item = start?.closest("li");
    event.preventDefault();
    if (cell && element.contains(cell) && (!item || cell.contains(item) === false)) {
      moveCell(cell as HTMLElement, event.shiftKey ? -1 : 1);
      publish();
      return;
    }
    if (item && element.contains(item)) {
      run(event.shiftKey ? "outdent" : "indent");
      return;
    }
    if (event.shiftKey) {
      setFirstLineIndent(false);
      return;
    }
    const block = blocksInSelection()[0];
    const current = window.getSelection();
    const live = current && current.rangeCount > 0 ? current.getRangeAt(0) : range;
    if (!live.collapsed || (block && atBlockStart(block, live))) {
      setFirstLineIndent(true);
      return;
    }
    // Chrome and Safari wrap the tab in a span that keeps its width.
    document.execCommand("insertText", false, "\t");
    publish();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (readOnly) return;
    if (event.key === "Escape") {
      leaveOnTab.current = true;
      return;
    }
    if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      onTab(event);
      return;
    }
    if (event.key !== "Shift" && event.key !== "Meta" && event.key !== "Control" && event.key !== "Alt") {
      leaveOnTab.current = false;
    }
    if (event.key === "Backspace" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const element = ref.current;
      const selection = window.getSelection();
      if (!element || !selection || !selection.isCollapsed || selection.rangeCount === 0) return;
      const block = selectedBlocks(element)[0];
      if (block && block.style.textIndent && atBlockStart(block, selection.getRangeAt(0))) {
        event.preventDefault();
        setFirstLineIndent(false);
      }
      return;
    }
    const command = isMac() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!command) return;
    const key = event.key.toLowerCase();
    const act = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (event.altKey && !event.shiftKey) {
      const heading = /^Digit([0-3])$/.exec(event.code);
      if (heading) act(() => setBlock(heading[1] === "0" ? "p" : `h${heading[1]}`));
      return;
    }
    if (event.altKey) return;
    if (event.shiftKey) {
      if (key === "x") act(() => run("strikeThrough"));
      else if (event.code === "Digit7") act(() => run("insertOrderedList"));
      else if (event.code === "Digit8") act(() => run("insertUnorderedList"));
      else if (key === "l") act(() => run("justifyLeft"));
      else if (key === "e") act(() => run("justifyCenter"));
      else if (key === "r") act(() => run("justifyRight"));
      else if (key === "j") act(() => run("justifyFull"));
      return;
    }
    if (key === "b") act(() => run("bold"));
    else if (key === "i") act(() => run("italic"));
    else if (key === "u") act(() => run("underline"));
    else if (key === "k") act(openLink);
    else if (key === ".") act(() => run("superscript"));
    else if (key === ",") act(() => run("subscript"));
    else if (key === "]") act(() => run("indent"));
    else if (key === "[") act(() => run("outdent"));
    else if (key === "\\") act(clearFormatting);
  }

  function clearFormatting() {
    run("removeFormat");
    setBlock("p");
    for (const block of blocksInSelection()) block.removeAttribute("style");
    publish();
  }

  return (
    <div className="paper-frame">
      {readOnly ? null : (
        <div className="format-bar" role="toolbar" aria-label={`Formatting for ${label}`}>
          <Tool label="Undo" keys={`${mod}Z`} onClick={() => run("undo")}>
            <Undo2 aria-hidden="true" />
          </Tool>
          <Tool label="Redo" keys={mac ? `${shift}${mod}Z` : `${mod}Y`} onClick={() => run("redo")}>
            <Redo2 aria-hidden="true" />
          </Tool>
          <select
            className="format-select"
            aria-label="Font"
            title="Font"
            value={format.font}
            onChange={(event) => run("fontName", event.target.value || "inherit")}
          >
            <option value="">Default font</option>
            {FONTS.map(([fontValue, name]) => (
              <option key={name} value={fontValue}>
                {name}
              </option>
            ))}
          </select>
          <select
            className="format-select"
            aria-label="Font size"
            title="Font size"
            value={format.size}
            onChange={(event) => setFontSize(event.target.value)}
          >
            <option value="" disabled>
              Size
            </option>
            {SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <select
            className="format-select"
            aria-label="Style"
            title={`Style (${mod}${alt}0 to 3)`}
            value={format.block}
            onChange={(event) => setBlock(event.target.value)}
          >
            {STYLES.map(([tag, name]) => (
              <option key={tag} value={tag}>
                {name}
              </option>
            ))}
          </select>
          <Tool label="Bold" keys={`${mod}B`} active={format.bold} onClick={() => run("bold")}>
            <Bold aria-hidden="true" />
          </Tool>
          <Tool label="Italic" keys={`${mod}I`} active={format.italic} onClick={() => run("italic")}>
            <Italic aria-hidden="true" />
          </Tool>
          <Tool label="Underline" keys={`${mod}U`} active={format.underline} onClick={() => run("underline")}>
            <Underline aria-hidden="true" />
          </Tool>
          <Tool label="Strikethrough" keys={`${shift}${mod}X`} active={format.strike} onClick={() => run("strikeThrough")}>
            <Strikethrough aria-hidden="true" />
          </Tool>
          <ColorMenu
            label="Text color"
            noneLabel="Default"
            colors={TEXT_COLORS}
            icon={<Baseline aria-hidden="true" />}
            onPick={(color) => run("foreColor", color ?? "inherit")}
          />
          <ColorMenu
            label="Highlight"
            noneLabel="None"
            colors={HIGHLIGHTS}
            icon={<Highlighter aria-hidden="true" />}
            onPick={(color) => run("hiliteColor", color ?? "transparent")}
          />
          <Tool label="Superscript" keys={`${mod}.`} active={format.sup} onClick={() => run("superscript")}>
            <Superscript aria-hidden="true" />
          </Tool>
          <Tool label="Subscript" keys={`${mod},`} active={format.sub} onClick={() => run("subscript")}>
            <Subscript aria-hidden="true" />
          </Tool>
          <Tool label="Align left" keys={`${shift}${mod}L`} active={format.align === "left"} onClick={() => run("justifyLeft")}>
            <AlignLeft aria-hidden="true" />
          </Tool>
          <Tool label="Align center" keys={`${shift}${mod}E`} active={format.align === "center"} onClick={() => run("justifyCenter")}>
            <AlignCenter aria-hidden="true" />
          </Tool>
          <Tool label="Align right" keys={`${shift}${mod}R`} active={format.align === "right"} onClick={() => run("justifyRight")}>
            <AlignRight aria-hidden="true" />
          </Tool>
          <Tool label="Justify" keys={`${shift}${mod}J`} active={format.align === "justify"} onClick={() => run("justifyFull")}>
            <AlignJustify aria-hidden="true" />
          </Tool>
          <select
            className="format-select"
            aria-label="Line spacing"
            title="Line spacing"
            defaultValue=""
            onChange={(event) => {
              setLineHeight(event.target.value);
              event.currentTarget.value = "";
            }}
          >
            <option value="" disabled>
              Spacing
            </option>
            <option value="1">1.0</option>
            <option value="1.15">1.15</option>
            <option value="1.5">1.5</option>
            <option value="2">2.0</option>
          </select>
          <Tool label="Bulleted list" keys={`${shift}${mod}8`} active={format.bullets} onClick={() => run("insertUnorderedList")}>
            <List aria-hidden="true" />
          </Tool>
          <Tool label="Numbered list" keys={`${shift}${mod}7`} active={format.numbers} onClick={() => run("insertOrderedList")}>
            <ListOrdered aria-hidden="true" />
          </Tool>
          <Tool label="Decrease indent" keys={`${mod}[`} onClick={() => run("outdent")}>
            <IndentDecrease aria-hidden="true" />
          </Tool>
          <Tool label="Increase indent" keys={`${mod}]`} onClick={() => run("indent")}>
            <IndentIncrease aria-hidden="true" />
          </Tool>
          <Tool label="Insert link" keys={`${mod}K`} onClick={openLink}>
            <Link2 aria-hidden="true" />
          </Tool>
          <Tool label="Remove link" onClick={() => run("unlink")}>
            <Unlink aria-hidden="true" />
          </Tool>
          <Tool label="Insert table" onClick={insertTable}>
            <Table aria-hidden="true" />
          </Tool>
          <Tool label="Horizontal line" onClick={() => run("insertHorizontalRule")}>
            <Minus aria-hidden="true" />
          </Tool>
          <Tool label="Clear formatting" keys={`${mod}\\`} onClick={clearFormatting}>
            <RemoveFormatting aria-hidden="true" />
          </Tool>
          <Tool label="Add an existing document" onClick={() => setImportOpen(true)}>
            <FileUp aria-hidden="true" />
          </Tool>
          {linkOpen ? (
            <form
              className="format-link"
              onSubmit={(event) => {
                event.preventDefault();
                addLink();
              }}
            >
              <label className="sr-only" htmlFor={`${id}-link`}>
                Link address
              </label>
              <input
                id={`${id}-link`}
                className="format-link-input"
                type="text"
                inputMode="url"
                autoFocus
                value={linkValue}
                placeholder="Paste or type a web address"
                aria-invalid={linkError ? true : undefined}
                onChange={(event) => {
                  setLinkValue(event.target.value);
                  setLinkError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setLinkOpen(false);
                    restoreSelection();
                  }
                }}
              />
              <button type="submit" className="format-link-button">
                Add link
              </button>
              <button
                type="button"
                className="format-link-button"
                onClick={() => {
                  setLinkOpen(false);
                  restoreSelection();
                }}
              >
                Cancel
              </button>
              {linkError ? (
                <span className="format-link-error" role="alert">
                  {linkError}
                </span>
              ) : null}
            </form>
          ) : null}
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
        aria-describedby={readOnly ? undefined : markKey ? `${id}-highlight ${id}-keys` : `${id}-keys`}
        data-active-point={focusIndex ?? undefined}
        contentEditable={!readOnly}
        spellCheck
        data-placeholder={placeholder}
        data-empty={empty ? "true" : "false"}
        className={compact ? "paper-input is-compact" : "paper-input"}
        onInput={publish}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        onFocus={() => {
          document.execCommand("defaultParagraphSeparator", false, "p");
          refresh();
        }}
        onBlur={() => {
          // Keep the selection as it was when focus left, before a menu can disturb it.
          const element = ref.current;
          const selection = window.getSelection();
          if (!element || !selection || selection.rangeCount === 0) return;
          const range = selection.getRangeAt(0);
          if (element.contains(range.commonAncestorContainer)) lastRange.current = range.cloneRange();
        }}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          if (event.dataTransfer.files.length) event.preventDefault();
        }}
        onKeyUp={reportSelection}
        onMouseUp={reportSelection}
      />
      {readOnly ? null : (
        <p className="sr-only" id={`${id}-keys`}>
          Tab indents the first line of a paragraph. To move out of the editor, press Escape and then Tab.
        </p>
      )}
      {markKey ? (
        <p className="sr-only" id={`${id}-highlight`}>
          The tutor is pointing at: {(highlights ?? []).join("; ")}
        </p>
      ) : null}
      {readOnly ? null : (
        <ImportDocument
          open={importOpen}
          onOpenChange={setImportOpen}
          pageLabel={label}
          hasContent={!empty}
          onImport={importDocument}
        />
      )}
    </div>
  );
}

/** The innermost paragraphs, headings, list items, and cells the selection touches. */
function selectedBlocks(root: HTMLElement): HTMLElement[] {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  if (range.collapsed) {
    const node = range.startContainer;
    const start = node instanceof HTMLElement ? node : node.parentElement;
    const block = start?.closest(BLOCKS);
    return block instanceof HTMLElement && block !== root && root.contains(block) ? [block] : [];
  }
  return [...root.querySelectorAll<HTMLElement>(BLOCKS)].filter(
    (block) => range.intersectsNode(block) && !block.querySelector(BLOCKS) && range.toString().length > 0,
  );
}

function atBlockStart(block: HTMLElement, range: Range) {
  if (!block.contains(range.startContainer)) return false;
  const probe = document.createRange();
  probe.selectNodeContents(block);
  probe.setEnd(range.startContainer, range.startOffset);
  return probe.toString().length === 0;
}

/** Tab in a table goes to the next cell, and adds a row after the last one. */
function moveCell(cell: HTMLElement, step: 1 | -1) {
  const table = cell.closest("table");
  if (!table) return;
  const cells = [...table.querySelectorAll<HTMLElement>("td, th")];
  let target = cells[cells.indexOf(cell) + step];
  if (!target && step === 1) {
    const lastRow = cell.closest("tr");
    if (!lastRow) return;
    const row = document.createElement("tr");
    for (let index = 0; index < lastRow.children.length; index += 1) {
      const next = document.createElement("td");
      next.appendChild(document.createElement("br"));
      row.appendChild(next);
    }
    lastRow.parentNode?.appendChild(row);
    target = row.firstElementChild as HTMLElement;
  }
  if (!target) return;
  const range = document.createRange();
  range.selectNodeContents(target);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Chrome can leave a list, table, or heading inside a paragraph. That is not valid HTML, and
 * it comes back with stray blank lines the next time the page loads, so lift it out.
 */
function liftBlocks(root: HTMLElement) {
  const strays = root.querySelectorAll("p > ul, p > ol, p > table, p > blockquote, p > h1, p > h2, p > h3");
  if (strays.length === 0) return;
  const caret = saveCaret(root);
  strays.forEach((block) => {
    const paragraph = block.parentElement;
    const parent = paragraph?.parentNode;
    if (!paragraph || !parent) return;
    const rest = paragraph.cloneNode(false) as HTMLElement;
    while (block.nextSibling) rest.appendChild(block.nextSibling);
    parent.insertBefore(block, paragraph.nextSibling);
    if (rest.textContent?.trim()) parent.insertBefore(rest, block.nextSibling);
    if (!paragraph.textContent?.trim()) paragraph.remove();
  });
  restoreCaret(root, caret);
}

/** The browser can only set one of seven sizes, so size 7 marks the text and this sets the real size. */
function applyPendingSize(root: HTMLElement, px: string) {
  if (!px) return;
  root.querySelectorAll("font[size='7'], span").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    const tagged = node.tagName === "FONT" && node.getAttribute("size") === "7";
    if (!tagged && node.style.fontSize !== "xxx-large") return;
    node.style.fontSize = `${px}px`;
    node.removeAttribute("size");
  });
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

/** Where each phrase sits in the page's text. A phrase that is gone, or that overlaps an earlier one, is left out. */
function markRanges(text: string, phrases: string[]) {
  const ranges: { index: number; start: number; end: number }[] = [];
  phrases.forEach((phrase, index) => {
    const needle = phrase.trim().replace(/\u00a0/g, " ");
    if (!needle) return;
    const start = text.indexOf(needle);
    if (start < 0) return;
    const end = start + needle.length;
    if (ranges.some((other) => start < other.end && other.start < end)) return;
    ranges.push({ index, start, end });
  });
  return ranges.sort((a, b) => a.start - b.start);
}

function pageText(root: HTMLElement) {
  return (root.textContent ?? "").replace(/\u00a0/g, " ");
}

function paintMarks(root: HTMLElement, phrases: string[], numbered: boolean) {
  const text = pageText(root);
  const wanted = markRanges(text, phrases);
  const marks = [...root.querySelectorAll<HTMLElement>("mark.tutor-mark")];
  if (marks.length === 0 && wanted.length === 0) return;
  // Leave marks that are already right alone. Repainting them on every keystroke would move
  // the caret and drop a font or size chosen for the next thing typed.
  const have: { index: string; text: string; label: string }[] = [];
  for (const mark of marks) {
    const last = have[have.length - 1];
    const index = mark.dataset.i ?? "";
    const piece = (mark.textContent ?? "").replace(/\u00a0/g, " ");
    if (last && last.index === index) last.text += piece;
    else have.push({ index, text: piece, label: mark.dataset.label ?? "" });
  }
  const same =
    have.length === wanted.length &&
    wanted.every((range, place) => {
      const mark = have[place];
      return (
        mark.index === String(range.index) &&
        mark.text === text.slice(range.start, range.end) &&
        mark.label === (numbered ? String(range.index + 1) : "")
      );
    });
  if (same) return;
  const caret = saveCaret(root);
  repaintMarks(root, phrases, numbered);
  restoreCaret(root, caret);
}

interface Caret {
  start: number;
  end: number;
  startNode: Node;
  startOffset: number;
  endNode: Node;
  endOffset: number;
}

/**
 * Records the selection so it can be put back after the page's nodes are moved. Character
 * offsets survive text nodes being split and merged. A caret in an empty paragraph or list
 * item has no characters to count, so the node it sits in is kept as well.
 */
function saveCaret(root: HTMLElement): Caret | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || document.activeElement !== root) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const measure = (node: Node, offset: number) => {
    const probe = document.createRange();
    probe.selectNodeContents(root);
    probe.setEnd(node, offset);
    return probe.toString().length;
  };
  return {
    start: measure(range.startContainer, range.startOffset),
    end: measure(range.endContainer, range.endOffset),
    startNode: range.startContainer,
    startOffset: range.startOffset,
    endNode: range.endContainer,
    endOffset: range.endOffset,
  };
}

function restoreCaret(root: HTMLElement, caret: Caret | null) {
  if (!caret) return;
  const locate = (target: number, node: Node, offset: number) => {
    if (node instanceof Element && node !== root && root.contains(node)) {
      return { node, offset: Math.min(offset, node.childNodes.length) };
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let seen = 0;
    let last: Text | null = null;
    for (let current = walker.nextNode(); current; current = walker.nextNode()) {
      const text = current as Text;
      if (seen + text.data.length >= target) return { node: text, offset: target - seen };
      seen += text.data.length;
      last = text;
    }
    return last ? { node: last, offset: last.data.length } : null;
  };
  const start = locate(caret.start, caret.startNode, caret.startOffset);
  const end = locate(caret.end, caret.endNode, caret.endOffset);
  if (!start || !end) return;
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function repaintMarks(root: HTMLElement, phrases: string[], numbered: boolean) {
  root.querySelectorAll("mark.tutor-mark").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const parts: { node: Text; start: number }[] = [];
  let full = "";
  let current = walker.nextNode();
  while (current) {
    const node = current as Text;
    parts.push({ node, start: full.length });
    full += node.data.replace(/\u00a0/g, " ");
    current = walker.nextNode();
  }
  const slices: { node: Text; from: number; to: number; index: number; first: boolean }[] = [];
  for (const range of markRanges(full, phrases)) {
    let first = true;
    for (const part of parts) {
      const nodeEnd = part.start + part.node.data.length;
      if (nodeEnd <= range.start || part.start >= range.end) continue;
      slices.push({
        node: part.node,
        from: Math.max(0, range.start - part.start),
        to: Math.min(part.node.data.length, range.end - part.start),
        index: range.index,
        first,
      });
      first = false;
    }
  }
  // Wrapped from the end of the page backwards, so the offsets of earlier pieces stay true.
  for (let i = slices.length - 1; i >= 0; i -= 1) {
    const slice = slices[i];
    const range = document.createRange();
    range.setStart(slice.node, slice.from);
    range.setEnd(slice.node, slice.to);
    const mark = document.createElement("mark");
    mark.className = "tutor-mark";
    mark.dataset.i = String(slice.index);
    if (numbered && slice.first) mark.dataset.label = String(slice.index + 1);
    range.surroundContents(mark);
  }
}
