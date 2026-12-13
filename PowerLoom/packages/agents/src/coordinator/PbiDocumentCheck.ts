import type { PowerLoomDb } from "@powerloom/db";
import type { ReadLog } from "../evidence/ReadLog";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { USER } from "../taskCreation/taskTargets";
import type { PbiDocument } from "./models/PbiDocument";
import { loadPbiDocuments } from "./pbiDocuments";
import { unnamedProblem, unreadDocuments } from "./unreadDocuments";

// What the Coordinator of a PBI owes before it hands the PBI on or reports on it (KI-062): each document of the PBI is
// read in the run or named as not read, so a reader of its result can tell what was left out.
export class PbiDocumentCheck {
  private constructor(private readonly documents: PbiDocument[]) {}

  static none(): PbiDocumentCheck {
    return new PbiDocumentCheck([]);
  }

  static async open(db: PowerLoomDb, pbiId: number): Promise<PbiDocumentCheck> {
    return new PbiDocumentCheck(await loadPbiDocuments(db, pbiId));
  }

  problemIn(text: string, log: ReadLog): string | null {
    return unnamedProblem(unreadDocuments(this.documents, log), text);
  }

  problemOfTask(task: CreatedTask, log: ReadLog): string | null {
    return task.assignee === USER ? null : this.problemIn(task.handoff?.package.body ?? task.goal, log);
  }
}
