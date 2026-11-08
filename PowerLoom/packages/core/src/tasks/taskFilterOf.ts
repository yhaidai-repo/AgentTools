import type { TaskFilter } from "../models/TaskFilter";
import type { TaskFilterParams } from "../models/TaskFilterParams";
import { periodOf } from "../periods";
import { TASK_TYPE_PATTERN } from "./customTaskTypes";
import { TASK_KINDS } from "./taskKinds";
import { TASK_PAGE_SIZES } from "./taskPageSizes";

const STATUSES: TaskFilter["status"][] = ["you", "open", "held", "done", "cancelled", "all"];

// The sort order value of the address when the latest change leads instead of what waits on you.
const UPDATED_FIRST = "updated";

// The Tasks page's filter, read from its address: a kind (a built-in one or a custom type), the status pill, the PBI
// choice, the period, the order and the page; anything else falls back to its default.
export function taskFilterOf(params: TaskFilterParams): TaskFilter {
  return {
    kind: TASK_KINDS.find((kind) => kind === params.kind) ?? (params.kind && TASK_TYPE_PATTERN.test(params.kind) ? params.kind : ""),
    status: STATUSES.find((status) => status === params.status) ?? "all",
    pbi: (params.pbi ?? "").trim(),
    range: periodOf(params.range),
    youFirst: params.sort !== UPDATED_FIRST,
    page: Math.max(Number(params.page) || 1, 1),
    size: TASK_PAGE_SIZES.includes(Number(params.size)) ? Number(params.size) : TASK_PAGE_SIZES[0],
  };
}
