import type { Outcome } from "@powerloom/core";
import type { Upload } from "./Upload";

/** What New task does, as its action wires it: create the task (for a flow: its first agent, blocked until it starts), attach the files, start the flow. */
export interface NewTaskSteps {
  /** Why PowerLoom would refuse the files, null when it takes them. */
  checkFiles(files: Upload[]): Promise<string | null>;
  createTask(): Promise<Outcome<string>>;
  attachFiles(taskId: string, files: Upload[]): Promise<string | null>;
  runFlow(taskId: string): Promise<Outcome<{ executionId: string }>>;
}
