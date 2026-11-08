import type { ConfluenceView } from "@powerloom/core";

// What the Confluence form shows: everything but the token, which the browser never gets. `usesFallback`: the vault saved
// nothing of its own yet and the old PowerLoom-wide account (.env) applies until it does.
export type ConfluenceValues = ConfluenceView;
