/** A file the run is allowed to read (an attachment of its PBI or its task), as bytes. */
export interface AttachedFile {
  id: number;
  fileName: string;
  bytes: Buffer;
}

export type AttachmentFetch = { ok: true; file: AttachedFile } | { ok: false; message: string };

/** Where the sandbox's copy tool gets the bytes of an attachment: only those the run can already read, by their `ATT-<n>`. */
export interface AttachmentSource {
  fetch(ref: string): Promise<AttachmentFetch>;
}
