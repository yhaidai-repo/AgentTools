import type { DenoModule } from "./DenoModule";

/** What `deno info --json` prints, as far as the import check reads it. */
export interface DenoGraph {
  roots: string[];
  modules: DenoModule[];
  redirects?: Record<string, string>;
}
