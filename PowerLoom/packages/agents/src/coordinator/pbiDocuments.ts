import { attachmentRef, documentUrl } from "@powerloom/core";
import { attachment, workItem, type PbiConfluencePage, type PowerLoomDb } from "@powerloom/db";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { PbiDocument } from "./models/PbiDocument";

interface Upload {
  id: number;
  fileName: string;
  sourceUrl: string | null;
  textChars: number | null;
}

// What a PBI gives its agents to read: the files uploaded for it (or fetched from a link) and the Confluence pages it
// lists. A page stored as an upload is that upload, not a second document.
export async function loadPbiDocuments(db: PowerLoomDb, pbiId: number): Promise<PbiDocument[]> {
  const [uploads, pages] = await Promise.all([loadUploads(db, pbiId), loadPages(db, pbiId)]);

  return [...uploads.map((upload) => uploadDocument(upload, pages)), ...pages.filter((page) => !isStored(page, uploads)).map(pageDocument)];
}

// Notes agents saved on a web page and files attached to a task's answer are not the PBI's documents.
async function loadUploads(db: PowerLoomDb, pbiId: number): Promise<Upload[]> {
  return db
    .select({ id: attachment.id, fileName: attachment.fileName, sourceUrl: attachment.sourceUrl, textChars: sql<number | null>`length(${attachment.text})` })
    .from(attachment)
    .where(and(eq(attachment.pbiId, pbiId), isNull(attachment.itemId), ne(attachment.origin, "agent")))
    .orderBy(attachment.id);
}

async function loadPages(db: PowerLoomDb, pbiId: number): Promise<PbiConfluencePage[]> {
  const [row] = await db.select({ pages: workItem.confluencePages }).from(workItem).where(eq(workItem.adoId, pbiId));

  return row?.pages ?? [];
}

function uploadDocument(upload: Upload, pages: PbiConfluencePage[]): PbiDocument {
  const page = pages.find((candidate) => isSameLink(candidate.url, upload.sourceUrl));
  const ref = attachmentRef(upload.id);

  return { ref, label: `${ref} (${upload.fileName})`, hasText: upload.textChars !== null, url: upload.sourceUrl, title: page?.title ?? null };
}

function pageDocument(page: PbiConfluencePage): PbiDocument {
  return { ref: page.url, label: `${page.title} (${page.url})`, hasText: true, url: page.url, title: page.title };
}

function isStored(page: PbiConfluencePage, uploads: Upload[]): boolean {
  return uploads.some((upload) => isSameLink(page.url, upload.sourceUrl));
}

function isSameLink(url: string, other: string | null): boolean {
  return other !== null && documentUrl(url) === documentUrl(other);
}
