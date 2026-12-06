/** An open question or human task (assigned to a person) that an agent task of an execution waits for, as its list row needs it. */
export interface PersonItem {
  id: string;
  kind: string;
  status: string;
  title: string;
  pbiId: number | null;
  flowExecutionId: string | null;
  parentId: string | null;
}
