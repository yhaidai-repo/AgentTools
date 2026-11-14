import type { RecordWorkContext } from "@powerloom/vault";
// A record for a project's register: an open question, a known issue or a fact (the claim is the title; no text).
export interface RegisterRecordInput {
  context?: RecordWorkContext;
  project: string;
  kind: "questions" | "issues" | "facts";
  title: string;
  text: string;
  default: string[];
  options: string[];
  /** Facts: where the claim was checked. */
  checkedIn?: string;
  /** Facts: days until the claim is re-checked; the vault's period when left out. */
  recheckDays?: number;
}
