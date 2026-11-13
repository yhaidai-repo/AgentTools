// A question or task the PBI already has (any status), as the agents' first message lists it.
export interface ExistingItem {
  id: string;
  kind: string;
  status: string;
  text: string;
  /** The person's answer or outcome note, if any. */
  resolution: string | null;
  /** The answers of the item's form as `label → value` lines (with the comment), once it is answered. */
  answers: string | null;
  /** The fields of the item's form as lines, while it is open. */
  form: string | null;
  attachmentIds: string[];
}
