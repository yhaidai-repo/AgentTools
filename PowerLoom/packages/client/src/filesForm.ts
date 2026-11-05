import type { AttachmentFile } from "@powerloom/core";

// The attachment endpoints take a multipart form with the files under "files".
export function filesForm(files: AttachmentFile[]): FormData {
  const form = new FormData();

  files.forEach((file) => form.append("files", new Blob([new Uint8Array(file.bytes)], { type: file.contentType || "application/octet-stream" }), file.fileName));

  return form;
}
