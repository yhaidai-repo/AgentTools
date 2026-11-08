import type { Actor } from "./Actor";

export interface JournalFilter {
  vault: string;
  connection?: string;
  agent?: string;
  /** Only this actor's calls (the caller's own). */
  actor?: Actor;
  sinceHours: number;
  limit: number;
}
