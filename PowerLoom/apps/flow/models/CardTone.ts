import type { StepTone } from "@/lib/stepLooks";

/** How an agent card on the Executions canvas is tinted: its step's tone, or failed when the execution failed on it. */
export type CardTone = StepTone | "failed";
