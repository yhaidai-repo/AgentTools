import type { CardTone } from "./CardTone";

/** How a step card on the Executions page looks: its tone, the muted status line under the name, and whether it is dimmed. */
export interface StepCardLook {
  tone: CardTone;
  line: string;
  dimmed: boolean;
}
