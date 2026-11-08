import type { Actor } from "./Actor";

export interface ActivityFilter {
  vault: string;
  instance: string;
  since: Date;
  /** This actor's own writes are left out. */
  exclude?: Actor;
}
