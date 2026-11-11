// What ref.read returns: the reference and its full text (a PBI's context, or JSON for a version, task, run, execution, draft).
export interface RefReadResult {
  ref: string;
  text: string;
}
