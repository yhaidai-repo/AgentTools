import type { AgentOptionChoice } from "./AgentOptionChoice";

// Declares one agent option, so clients can label it, explain it and check its value.
// Declared by the agent's code (its defaults), never edited by clients; the value lives in AgentDefinition.options.
export interface AgentOptionSpec {
  key: string;
  label: string;
  /** What changes when the value changes. */
  description: string;
  min: number;
  max: number;
  /** The value the code uses while the definition holds none; shown instead of the minimum. */
  default?: number;
  /** The form's step; 1 when left out (decimals need it). */
  step?: number;
  /** The only values allowed, each with its label; the form shows a list instead of a number field. */
  choices?: AgentOptionChoice[];
}
