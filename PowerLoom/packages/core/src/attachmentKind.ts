import { extname } from "node:path";

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

/** What read_attachment answers for a file that has no text, so the agent is told what it holds and what to do, not given an error or garbage: an image can't be read yet;
 *  any other file is binary (an archive, a program, a document of a type with no reader) and is looked at in the sandbox. */
export function noTextAnswer(ref: string, fileName: string, sizeBytes: number): string {
  const extension = extname(fileName).toLowerCase();
  const kind = extension === "" ? "no extension" : extension.slice(1);

  if (IMAGE_EXTENSIONS.includes(extension)) {
    return `${ref} (${fileName}) has no text: images can't be read yet.`;
  }

  return `${ref} (${fileName}) is a binary file (${kind}, ${sizeText(sizeBytes)}): copy it into the sandbox with sandbox_copy_attachment to inspect it. It has no text to read.`;
}

function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} bytes`;
}
