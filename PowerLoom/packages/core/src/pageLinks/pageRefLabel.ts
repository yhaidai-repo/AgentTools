import type { PageRef } from "../models/PageRef";

// How a page is named in a result's list of links; unique across the kinds.
export function pageRefLabel(ref: PageRef): string {
  switch (ref.kind) {
    case "run":
      return `RUN-${ref.key}`;
    case "pbi":
      return `PBI-${ref.key}`;
    case "review":
      return `Review of PR ${ref.key}`;
    default:
      return ref.key;
  }
}
