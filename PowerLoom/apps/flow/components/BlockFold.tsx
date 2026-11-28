"use client";

import { useState, type MouseEvent, type ReactNode } from "react";

interface BlockFoldProps {
  defaultOpen: boolean;
  waitsOnYou: boolean;
  /** The header line's facts (links stay links: a click on one does not fold). */
  header: ReactNode;
  /** What a folded header adds: the steps count. */
  foldedNote: string;
  /** The header's right end: the execution's last activity. */
  aside: ReactNode;
  children: ReactNode;
}

// An execution's block on the Tasks page: its header line folds and unfolds its step rows.
export function BlockFold({ defaultOpen, waitsOnYou, header, foldedNote, aside, children }: BlockFoldProps) {
  const [open, setOpen] = useState(defaultOpen);
  const toggle = () => setOpen((wasOpen) => !wasOpen);

  return (
    <section className={`task-block${waitsOnYou ? " waits" : ""}${open ? "" : " folded"}`}>
      <div className="task-block-head" onClick={(event) => toggleUnlessControl(event, toggle)}>
        <button type="button" className="task-block-chevron" aria-expanded={open} aria-label={open ? "Fold" : "Unfold"} onClick={toggle}>{open ? "▾" : "▸"}</button>
        {header}
        <span className="task-block-count">{open ? null : foldedNote}</span>
        <span className="task-block-aside">{aside}</span>
      </div>
      {open && <div className="task-block-steps">{children}</div>}
    </section>
  );
}

// The chevron is the keyboard's way; a click elsewhere on the line folds too, but a link or the chevron acts on its own.
function toggleUnlessControl(event: MouseEvent<HTMLElement>, toggle: () => void): void {
  if ((event.target as HTMLElement).closest("a, button")) {
    return;
  }

  toggle();
}
