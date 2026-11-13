// What ref.read returns: the reference, the file or folder it is in the backlog tree (`<vault>/<path>` from the backlog mount;
// null when it has none) and its full text (a PBI's context, or JSON for a version, task, run, execution, draft).
export interface RefReadResult {
  ref: string;
  file: string | null;
  text: string;
}
