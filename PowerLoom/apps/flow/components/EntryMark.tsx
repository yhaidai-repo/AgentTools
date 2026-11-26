"use client";

import type { MouseEvent } from "react";

// Which card an orchestrated flow starts with: the entry carries an "entry" tag; on every other card a button, shown like
// the remove button, makes it the entry instead.
export function EntryMark({ label, isEntry, onMark }: { label: string; isEntry: boolean; onMark(): void }) {
  if (isEntry) {
    return <span className="agent-node-entry" title={`${label} is the entry: the flow starts with it, and its connections are the agents it may call`}>entry</span>;
  }

  const text = `Make ${label} the entry`;

  function mark(event: MouseEvent) {
    event.stopPropagation();
    onMark();
  }

  return (
    <button type="button" className="node-set-entry nodrag nopan" onClick={mark} title={text} aria-label={text}>
      set entry
    </button>
  );
}
