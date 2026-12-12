/** An open question or human task (assigned to a person) that an agent task of an execution waits for, as its list row needs it. */
export interface PersonItem {
  id: string;
  kind: string;
  status: string;
  title: string;
  pbiId: number | null;
  flowExecutionId: string | null;
  parentId: string | null;
  /** When the item last changed (ISO text); left out where the row doesn't read it. */
  updatedAt?: string;
  /** A fact proposal (core's isFactProposal): vault upkeep that needs the person's answer but holds nothing. Left out when not. */
  isFactProposal?: boolean;
}
