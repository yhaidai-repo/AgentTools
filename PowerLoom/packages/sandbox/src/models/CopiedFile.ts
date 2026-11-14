/** A file copied into the sandbox as bytes: where it is, how big it is, and the SHA-256 of what arrived (checked inside the sandbox against what was sent). */
export interface CopiedFile {
  path: string;
  bytes: number;
  sha256: string;
}
