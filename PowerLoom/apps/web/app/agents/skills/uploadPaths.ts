// A server action keeps only the last part of a file's name (Next parses the form without paths), so an upload's file
// carries its path inside the upload percent-encoded.
export function encodeUploadPath(path: string): string {
  return encodeURIComponent(path);
}

export function decodeUploadPath(fileName: string): string {
  return decodeURIComponent(fileName);
}
