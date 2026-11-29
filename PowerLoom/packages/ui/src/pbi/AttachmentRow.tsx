import { attachmentRef } from "@powerloom/core/src/attachmentIds";
import type { ReactNode } from "react";
import { HrefLink } from "../components/HrefLink";
import { TimeAgo } from "../components/TimeAgo";
import { formatBytes } from "../lib/format";
import type { AttachmentEntry } from "../models/AttachmentEntry";

// Who added the file: the user, or the worker fetching a linked document (refreshed when that document changes).
const ORIGINS: Record<string, string> = { upload: "you", ado: "ADO (linked)", confluence: "Confluence (linked)", agent: "agent's notes (linked)" };

interface AttachmentRowProps {
  entry: AttachmentEntry;
  /** The file's address (the web app serves the download). */
  href: string;
  /** The page of the item the file is for, when it is for one. */
  itemHref: string | null;
  /** What the file is the content of, already cut short (a linked document's address). */
  sourceNote: ReactNode;
}

// A compact attachment line (user decision 2026-10-18): the file, where it came from and what it is the content of on a quiet
// line under it, its size, what the agents read, and when it came.
export function AttachmentRow({ entry, href, itemHref, sourceNote }: AttachmentRowProps) {
  return (
    <div className="item-row file-row">
      <span className="id">{attachmentRef(entry.id)}</span>
      <span className="item-title">
        <HrefLink plain href={href}>{entry.fileName}</HrefLink>
        <span className="file-meta">
          {ORIGINS[entry.origin]}{entry.sourceVersion ? ` v${entry.sourceVersion}` : ""}
          {entry.itemId && itemHref && <> · for <HrefLink href={itemHref}>{entry.itemId}</HrefLink></>}
          {sourceNote}
        </span>
      </span>
      <span className="item-state">{formatBytes(entry.sizeBytes)} · {entry.textChars === null ? "no text" : `${entry.textChars} chars`} · <TimeAgo date={entry.createdAt} /></span>
    </div>
  );
}
