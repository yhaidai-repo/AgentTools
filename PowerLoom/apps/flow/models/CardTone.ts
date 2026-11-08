import type { StepTone } from "@/lib/stepLooks";

/** How a step card on the Executions page is tinted: its step's tone, or failed when the execution failed on it. */
export type CardTone = StepTone | "failed";
