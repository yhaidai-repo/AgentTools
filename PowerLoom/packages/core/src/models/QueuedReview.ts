/** A review task the API queued: its id, and what the head check said (null: nothing to add). */
export interface QueuedReview {
  taskId: string;
  note: string | null;
}
