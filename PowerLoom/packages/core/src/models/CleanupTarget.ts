// One artefact of a cleanup report: what it is, its size, and its age in days (null where the store doesn't know it).
export interface CleanupTarget {
  target: string;
  bytes: number;
  ageDays?: number | null;
}
