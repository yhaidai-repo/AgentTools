import type { RunSpan } from "./RunSpan";

// One of the vault's agent runs: its id and agent, and the span it ran.
export interface VaultRunSpan extends RunSpan {
  id: number;
  stage: string;
}
