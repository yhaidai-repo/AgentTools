import { parseAttachmentRef } from "@powerloom/core";
import type { ReadLog } from "../evidence/ReadLog";
import type { ReadInput } from "../models/ReadInput";
import type { PbiDocument } from "./models/PbiDocument";

// The tools that open a document, and the input that names it: an upload by its id or ref, a page by its link.
const DOCUMENT_INPUTS: Record<string, string> = { read_attachment: "id", ref_read: "ref", pbi_read: "ref", read_confluence_page: "url" };

export function unreadDocuments(documents: PbiDocument[], log: ReadLog): PbiDocument[] {
  const opened = new Set(log.inputs().flatMap(openedBy));

  return documents.filter((document) => !namesOf(document.ref, document.url).some((name) => opened.has(normalized(name))));
}

export function unnamedProblem(unread: PbiDocument[], text: string): string | null {
  const unnamed = unread.filter((document) => !isNamedIn(document, text));

  if (unnamed.length === 0) {
    return null;
  }

  return [
    "The PBI's documents below were neither read in this run nor named as not read. Read each one, or name it in what you send as not read, with why (for example \"ATT-7 not read: an image\"):",
    ...unnamed.map(lineOf),
  ].join("\n");
}

function openedBy({ tool, input }: ReadInput): string[] {
  const key = DOCUMENT_INPUTS[tool];
  const value = key === undefined || typeof input !== "object" || input === null ? undefined : (input as Record<string, unknown>)[key];

  return typeof value === "string" ? [normalized(value)] : [];
}

function isNamedIn(document: PbiDocument, text: string): boolean {
  return namesOf(document.ref, document.url, document.title).some((name) => new RegExp(`(?<![A-Za-z0-9])${escaped(name)}(?![A-Za-z0-9])`, "i").test(text));
}

function namesOf(...names: (string | null)[]): string[] {
  return names.filter((name): name is string => name !== null && name.trim() !== "");
}

function lineOf(document: PbiDocument): string {
  const how = document.hasText ? `read it with ${parseAttachmentRef(document.ref) === null ? "read_confluence_page" : "read_attachment"}` : "it has no text: name it";

  return `- ${document.label}: ${how}`;
}

function normalized(name: string): string {
  return name.trim().toLowerCase();
}

function escaped(name: string): string {
  return name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
