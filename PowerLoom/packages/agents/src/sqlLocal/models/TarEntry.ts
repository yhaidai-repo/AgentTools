// One file of an archive: its path inside it and its text.
export interface TarEntry {
  path: string;
  content: string;
}
