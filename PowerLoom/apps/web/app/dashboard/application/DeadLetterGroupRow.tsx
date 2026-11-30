"use client";

import { useState } from "react";
import { TimeAgo } from "@/components/TimeAgo";
import { DeadLetterRow } from "./DeadLetterRow";
import type { DeadLetterGroup } from "./deadLetterGroups";

// One kind of dead letter as a single line: what went wrong in plain words, how many, and when the latest came. The raw
// letters, each with Replay and Discard, are behind Details.
export function DeadLetterGroupRow({ group }: { group: DeadLetterGroup }) {
  const [isOpen, setIsOpen] = useState(false);
  const count = group.total;

  return (
    <div className="dead-letter-group">
      <div className="item-row">
        <span className="dot error" />
        <span className="item-title">{group.summary}{count > 1 && <span className="muted"> ×{count}</span>}</span>
        <span className="item-state">{group.letters.length > 0 && <TimeAgo date={group.letters[0].sentAt} />}</span>
        {group.letters.length > 0 && <button type="button" className="secondary" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>{isOpen ? "Hide details" : "Details"}</button>}
      </div>
      {isOpen && count > group.letters.length && <p className="hint">{group.letters.length} of {count} shown, the latest.</p>}
      {isOpen && group.letters.map((letter) => <DeadLetterRow key={letter.id} letter={letter} />)}
    </div>
  );
}
