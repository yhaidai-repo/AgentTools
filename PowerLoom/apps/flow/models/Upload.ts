/** A file of a form, as readUploads gives it. */
export interface Upload {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}
