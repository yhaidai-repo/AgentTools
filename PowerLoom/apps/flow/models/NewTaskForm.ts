/** What the Run dialog's New task tab holds: the task's text and the repos its agents work in. */
export interface NewTaskForm {
  title: string;
  description: string;
  acceptanceCriteria: string;
  repos: string[];
}
