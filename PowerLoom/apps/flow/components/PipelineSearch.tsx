"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

interface PipelineSearchProps {
  query: string;
  onQueryChange(query: string): void;
  /** How many pipelines match; null while the query is blank. */
  found: number | null;
  total: number;
}

// The pipeline search: a magnifier on a round glass button that opens into a one-line field with an underline. Esc, or leaving it empty, closes it
// back to the magnifier; with text it stays open.
export function PipelineSearch({ query, onQueryChange, found, total }: PipelineSearchProps) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      field.current?.focus();
    }
  }, [open]);

  const openSearch = () => {
    if (open) {
      field.current?.focus();

      return;
    }

    setOpen(true);
  };

  const close = () => {
    onQueryChange("");
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      close();
      toggle.current?.focus();
    }
  };

  const onBlur = () => {
    if (query.trim() === "") {
      close();
    }
  };

  return (
    <div className={`pipeline-search glass${open ? " open" : ""}`}>
      <button type="button" ref={toggle} className="search-toggle" onClick={openSearch} title="Search pipelines" aria-label="Search pipelines" aria-expanded={open}>
        <MagnifierIcon />
      </button>
      <input ref={field} className="search-field" value={query} onChange={(event) => onQueryChange(event.target.value)} onKeyDown={onKeyDown} onBlur={onBlur} placeholder="Search pipelines" aria-label="Search pipelines" tabIndex={open ? 0 : -1} />
      {found !== null && <span className="search-count">{found} of {total}</span>}
    </div>
  );
}

function MagnifierIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}
