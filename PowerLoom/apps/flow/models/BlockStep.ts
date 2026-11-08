import type { AgentBlockStep } from "./AgentBlockStep";
import type { HumanBlockStep } from "./HumanBlockStep";

// A row of an execution's block on the Tasks page.
export type BlockStep = AgentBlockStep | HumanBlockStep;
