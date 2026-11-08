/** The text of a task and the repos it names, as a form shows them. */
export interface TaskContentValues {
  title: string;
  description: string;
  acceptanceCriteria: string;
  repos: string[];
}
