import type { RegisterNoteRecord } from "../models/RegisterNoteRecord";
import { parseRecordWorkReferences } from "./recordWorkReferences";

const RECORD_HEADING = /^## (\[RESOLVED\] )?([A-Z]+-\d+)\b[ \t]*(.*)$/gm;
const BOLD_LINE = /^\*\*(.+)\*\*\s*$/m;
const METADATA_STATUS = /^> \*\*(\w+)\*\*/m;
const CHECKED_IN = /^\*\*Checked in\*\*:[ \t]*(.+?)[ \t]*$/m;
const STALE_BECAUSE = /^\*\*Stale because\*\*:[ \t]*(.+?)[ \t]*$/m;
const OPEN_STATUS = "open";
const FACT_ID_PREFIX = "FACT-";
const RETIRED_STATUS = "retired";

// The records of a register note. Both layouts are read: the title in the heading (`## [RESOLVED] OQ-001 Title`), and
// the older one with the title as a bold line under `## OQ-001`. The same layouts VaultCapture's `register` reads.
export function parseRegisterRecords(noteText: string): RegisterNoteRecord[] {
  const headings = [...noteText.matchAll(RECORD_HEADING)];

  return headings.map((heading, index) => toRecord(heading, noteText.slice(heading.index + heading[0].length, headings[index + 1]?.index)));
}

function toRecord(heading: RegExpMatchArray, body: string): RegisterNoteRecord {
  const workItems = parseRecordWorkReferences(body);
  const status = METADATA_STATUS.exec(body)?.[1] ?? "";
  const markedResolved = heading[1] !== undefined;
  const recheckAfter = dateAfter(body, "Re-check after");
  const checkedIn = CHECKED_IN.exec(body)?.[1];
  const staleBecause = STALE_BECAUSE.exec(body)?.[1];

  return {
    ...(workItems.length ? { workItems } : {}),
    id: heading[2],
    title: heading[3].trim() || BOLD_LINE.exec(body)?.[1] || "",
    status,
    resolved: markedResolved || isClosedStatus(heading[2], status),
    created: dateAfter(body, "Created"),
    updated: dateAfter(body, "Updated"),
    ...(recheckAfter ? { recheckAfter } : {}),
    ...(checkedIn ? { checkedIn } : {}),
    ...(staleBecause ? { staleBecause } : {}),
  };
}

// A fact is live (Current or Stale) until it is retired; the other records are open until they carry another status.
function isClosedStatus(id: string, status: string): boolean {
  if (id.startsWith(FACT_ID_PREFIX)) {
    return status.toLowerCase() === RETIRED_STATUS;
  }

  return status !== "" && status.toLowerCase() !== OPEN_STATUS;
}

function dateAfter(body: string, label: string): string | null {
  return new RegExp(`${label}:? (\\d{4}-\\d{2}-\\d{2})`).exec(body)?.[1] ?? null;
}
