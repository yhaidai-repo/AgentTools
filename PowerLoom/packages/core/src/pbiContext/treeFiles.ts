// Where the backlog tree keeps what a task owns, from a stored note path (the C# BacklogTree is the only place that decides a
// path; these read a stored one): a task is a note `<place>/<taskId>.md` with its runs and files in the folder `<place>/<taskId>/`,
// and a work item's executions and results of deleted tasks are in its folder.

/** The folder of a task's runs and files: its note path without the extension. */
export function taskFolderOf(taskNote: string): string {
  return taskNote.replace(/\.md$/, "");
}

/** A run's result note, in its run's folder under the task. */
export function resultFileOf(taskNote: string, runId: number): string {
  return `${taskFolderOf(taskNote)}/RUN-${runId}/result.md`;
}

/** The folder of a flow execution's tasks, in the folder of the work item whose note this is. */
export function executionFolderIn(pbiNote: string, flowId: string, executionId: string): string {
  return `${folderOf(pbiNote)}/flows/${flowId}/${executionId}`;
}

/** Where the note of a task that was deleted would be (its stored path is cleared with the note, its runs stay): in the
 *  execution's folder of its work item, else in the work item's management folder, else in `tasks/`. */
export function deletedTaskNoteOf(taskId: string, pbiNote: string | null, execution: { flowId: string; executionId: string } | null): string {
  if (!pbiNote) {
    return `tasks/${taskId}.md`;
  }

  const container = execution ? executionFolderIn(pbiNote, execution.flowId, execution.executionId) : `${folderOf(pbiNote)}/management`;

  return `${container}/${taskId}.md`;
}

/** A run's result whose task is gone: in the work item's management folder, by its run. */
export function orphanResultFileOf(pbiNote: string, runId: number): string {
  return `${folderOf(pbiNote)}/management/RUN-${runId}/result.md`;
}

function folderOf(note: string): string {
  return note.slice(0, note.lastIndexOf("/"));
}
