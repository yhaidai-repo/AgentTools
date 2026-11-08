// A snapshot folder unpacked inside the container: the folder and the paths of its files, relative to it.
export interface StagedSnapshot {
  folder: string;
  files: string[];
}
