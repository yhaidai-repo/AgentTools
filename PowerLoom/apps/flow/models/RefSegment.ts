/** A piece of a message: plain text, or the id of an execution it names (FX-12), which the page links. */
export interface RefSegment {
  text: string;
  executionId: string | null;
}
