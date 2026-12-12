import type { TaskFilter } from "../models/TaskFilter";
import type { TaskFilterParams } from "../models/TaskFilterParams";
import { periodOf } from "../periods";
import { TASK_TYPE_PATTERN } from "./customTaskTypes";
import { TASK_KINDS } from "./taskKinds";
import { TASK_PAGE_SIZES } from "./taskPageSizes";

const MAX_SEARCH_LENGTH = 100;
const STATUSES: TaskFilter["status"][] = ["you", "open", "held", "done", "cancelled", "all"];

// The Tasks page's filter, read from its address: a kind (a built-in one or a custom type), the status pill, the PBI
// choice, the period and the page; anything else falls back to its default.
export function taskFilterOf(params: TaskFilterParams): TaskFilter {
  return {
    kind: TASK_KINDS.find((kind) => kind === params.kind) ?? (params.kind && TASK_TYPE_PATTERN.test(params.kind) ? params.kind : ""),
    status: STATUSES.find((status) => status === params.status) ?? "all",
    pbi: (params.pbi ?? "").trim(),
    q: (params.q ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
    range: periodOf(params.range),
    page: Math.max(Number(params.page) || 1, 1),
    size: TASK_PAGE_SIZES.includes(Number(params.size)) ? Number(params.size) : TASK_PAGE_SIZES[0],
  };
}

// A PBI choice names a PBI by its id; "none" and "" are the other choices.
export function isPbiId(pbi: string): boolean {
  return /^\d+$/.test(pbi);
}
