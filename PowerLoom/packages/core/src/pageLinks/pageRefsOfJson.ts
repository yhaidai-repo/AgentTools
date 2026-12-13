import type { PageRef, PageRefKind } from "../models/PageRef";
import { pageRefOfName } from "./pageRefOfName";

const NUMBER_KINDS = new Map<string, PageRefKind>([["runId", "run"], ["adoId", "pbi"], ["pbiId", "pbi"], ["prId", "review"]]);
const NAME_KEYS = new Set(["itemId", "taskId", "questionId", "id", "runId", "executionId", "pbiId"]);

// The ids a tool's JSON result names by its keys (taskId, runId, executionId, pbiId, adoId, prId, id); [] when the text is not JSON.
export function pageRefsOfJson(text: string): PageRef[] {
  const value = parsed(text);

  if (value === undefined) {
    return [];
  }

  return [...entriesOf(value, "")].map(([key, entry]) => refOfEntry(key, entry)).filter((ref): ref is PageRef => ref !== null);
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function* entriesOf(value: unknown, key: string): Generator<[string, unknown]> {
  yield [key, value];

  if (Array.isArray(value)) {
    for (const item of value) {
      yield* entriesOf(item, key);
    }

    return;
  }

  if (value !== null && typeof value === "object") {
    for (const [name, child] of Object.entries(value)) {
      yield* entriesOf(child, name);
    }
  }
}

function refOfEntry(key: string, value: unknown): PageRef | null {
  const kind = NUMBER_KINDS.get(key);
  const digits = positiveInteger(value);

  if (kind && digits) {
    return { kind, key: digits };
  }

  if (!NAME_KEYS.has(key) || typeof value !== "string") {
    return null;
  }

  return pageRefOfName(value);
}

function positiveInteger(value: unknown): string | null {
  const text = typeof value === "number" || typeof value === "string" ? String(value) : "";

  return /^[1-9]\d*$/.test(text) ? text : null;
}
