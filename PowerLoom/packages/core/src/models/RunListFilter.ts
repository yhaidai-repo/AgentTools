import type { FlowScope } from "./FlowScope";

// The Runs page filters, read from the URL. agent: "" = every agent; outcome: "" = every outcome.
export interface RunListFilter extends FlowScope {
  agent: string;
  range: string;
  outcome: string;
}
