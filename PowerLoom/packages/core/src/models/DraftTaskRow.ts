// A docs task of a draft, as the vault review's draft candidates read it.
export interface DraftTaskRow {
  id: string;
  status: string;
  draftKey: string | null;
  draft: string | null;
  captured: string | null;
  /** The draft's task ids, on the task PowerLoom's scan marked. */
  stuck: string[] | null;
  /** The scan marked it without a retry: its tasks ended before retries began. */
  notRetried: boolean | null;
}
