import type { PageLink } from "../models/PageLink";
import type { PageLinkBases } from "../models/PageLinkBases";
import type { PageRef } from "../models/PageRef";

// Each page of the apps, checked against their routes: Flow /tasks/[itemId] and /executions/[id]; Management /agents/runs/[id], /pbis/[adoId] and /reviews/[prId].
export function pageLinkOfRef(ref: PageRef, vault: string, bases: PageLinkBases): PageLink | null {
  const base = baseAndPath(ref, bases);

  if (!base || !base.base) {
    return null;
  }

  return { id: labelOf(ref), url: `${base.base.replace(/\/+$/, "")}${base.path}?vault=${encodeURIComponent(vault)}` };
}

function baseAndPath(ref: PageRef, bases: PageLinkBases): { base: string; path: string } | null {
  const key = encodeURIComponent(ref.key);

  switch (ref.kind) {
    case "task":
      return { base: bases.flow, path: `/tasks/${key}` };
    case "execution":
      return { base: bases.flow, path: `/executions/${key}` };
    case "run":
      return { base: bases.web, path: `/agents/runs/${key}` };
    case "pbi":
      return { base: bases.web, path: `/pbis/${key}` };
    case "review":
      return { base: bases.web, path: `/reviews/${key}` };
  }
}

function labelOf(ref: PageRef): string {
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
