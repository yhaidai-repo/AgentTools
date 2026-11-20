import type { CreatedTask } from "../../taskCreation/models/CreatedTask";

// What ends a planning or implementation run's work: the GSD command it then refuses (with every sub-agent), the hand-off
// that ends the work, and the refusal's words.
export interface WorkStop {
  step: string;
  endsWork: (task: CreatedTask) => boolean;
  reason: string;
}
