// A file attached to a PBI as its page lists it (core's ATTACHMENT_SUMMARY_COLUMNS).
export interface AttachmentEntry {
  id: number;
  itemId: string | null;
  origin: string;
  sourceVersion: number | null;
  fileName: string;
  sizeBytes: number;
  /** The characters of text the agents read; null for an image. */
  textChars: number | null;
  createdAt: Date;
}
