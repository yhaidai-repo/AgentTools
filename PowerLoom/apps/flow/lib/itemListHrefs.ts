import type { ItemListHrefs } from "@powerloom/ui";
import { executionUrl, taskUrl } from "./webUrl";

/** Where the shared item list links to from Flow: each item's page and its execution here. */
export const itemListHrefs: ItemListHrefs = { item: (item) => taskUrl(item.id), execution: executionUrl };
