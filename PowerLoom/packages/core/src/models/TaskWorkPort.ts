import type { AttachmentFile } from "./AttachmentFile";
import type { CreatedTask } from "./CreatedTask";
import type { NewTask } from "./NewTask";
import type { Outcome } from "./Outcome";
import type { RemovedTaskDependency } from "./RemovedTaskDependency";
import type { SavedSchedule } from "./SavedSchedule";
import type { SubmitFindingRequest } from "./SubmitFindingRequest";
import type { TaskEdit } from "./TaskEdit";
import type { TaskScheduleInput } from "./TaskScheduleInput";

// The task and schedule changes the web made through the API directly before stage 3 of the powerloom-mcp design.
export interface TaskWorkPort {
  createTask(task: NewTask, actor: string): Promise<Outcome<CreatedTask>>;
  saveSchedule(schedule: TaskScheduleInput): Promise<Outcome<SavedSchedule>>;
  deleteSchedule(id: number): Promise<Outcome<void>>;
  // Creates the schedule's task now unless one of its tasks still waits; what happened.
  tickSchedule(id: number): Promise<Outcome<string>>;
  // The user's notes on an agent task; `loadedText` as for a PBI's notes.
  saveTaskNotes(itemId: string, text: string, loadedText: string): Promise<Outcome<string>>;
  // An agent task's title and description, while it isn't running; its id.
  editTask(edit: TaskEdit): Promise<Outcome<string>>;
  // An agent task's priority (null clears it), while it is still to do; its id.
  setTaskPriority(itemId: string, priority: number | null): Promise<Outcome<string>>;
  // Takes one item off what a task waits for (a person's call); what it still depends on and its status.
  removeTaskDependency(adoId: number | null, itemId: string, dependencyId: string): Promise<Outcome<RemovedTaskDependency>>;
  // Stores files on a task that is still to do (and on its PBI, when it has one); their refs (ATT-nnn).
  attachToTask(itemId: string, files: AttachmentFile[]): Promise<Outcome<string[]>>;
  /** Saves the user's version of a finding and marks it in-progress, for the register job (the vault rules' "ask the user first"); PowerLoom checks the request. */
  startFindingSubmit(request: SubmitFindingRequest): Promise<Outcome<void>>;
  /** Whether PowerLoom would store the files (it judges every upload); stores nothing. */
  checkAttachments(files: AttachmentFile[]): Promise<Outcome<void>>;
}
