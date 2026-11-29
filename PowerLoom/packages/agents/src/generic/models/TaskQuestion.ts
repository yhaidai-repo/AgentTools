import type { CreatedTask } from "../../taskCreation/models/CreatedTask";

/** A question PowerLoom itself asks under a task about how its run ended. */
export interface TaskQuestion {
  runId: number;
  /** The run's commit step the question is written in, so a repeated call writes it once. */
  stepKey: string;
  title: string;
  create: (earlierCount: number) => CreatedTask;
}
