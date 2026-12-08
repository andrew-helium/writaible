"use client";

import { useEffect, useRef } from "react";
import { highlightHtml } from "@/lib/text";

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
  const ref = useRef<HTMLTextAreaElement>(null);
  const readOnly = !onChange;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.max(element.scrollHeight, compact ? 180 : 420)}px`;
  }, [value, highlight, compact]);

  return (
    <div className="paper-frame">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <div className="paper-backdrop" aria-hidden="true" dangerouslySetInnerHTML={{ __html: highlightHtml(value, highlight ?? "") }} />
      <textarea
        ref={ref}
        id={id}
        className={compact ? "paper-input is-compact" : "paper-input"}
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        spellCheck
        aria-describedby={highlight ? `${id}-highlight` : undefined}
        onChange={(event) => onChange?.(event.target.value)}
        onSelect={(event) => {
          const target = event.currentTarget;
          const selected = target.value.slice(target.selectionStart ?? 0, target.selectionEnd ?? 0);
          onSelect?.(selected);
        }}
      />
      {highlight ? (
        <p className="sr-only" id={`${id}-highlight`}>
          The tutor is pointing at: {highlight}
        </p>
      ) : null}
    </div>
  );
}
