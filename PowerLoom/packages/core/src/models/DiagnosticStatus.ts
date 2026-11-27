import type { Attention } from "./Attention";
import type { ComponentState } from "./ComponentState";
import type { RunnerStatus } from "./RunnerStatus";

/** PowerLoom's status summed up for a problem report, or why it couldn't be read. */
export type DiagnosticStatus =
  | { database: ComponentState; runner: Pick<RunnerStatus, "state" | "reachable" | "runningTask" | "detail">; attention: Attention[] }
  | { unavailable: string };
