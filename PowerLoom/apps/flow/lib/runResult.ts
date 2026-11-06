import type { RunView } from "./views";

export interface ShownResult {
  kind: "result" | "error" | "outputs" | "none";
  text: string;
}

/** What the Results section shows of a run: the result it wrote, else its result items' text, its error, the names of its outputs, else nothing. */
export function shownResultOf(run: Pick<RunView, "resultBody" | "resultItemsBody" | "error" | "outputs">): ShownResult {
  const text = run.resultBody || run.resultItemsBody;

  if (text) {
    return { kind: "result", text };
  }

  if (run.error) {
    return { kind: "error", text: run.error };
  }

  return run.outputs.length > 0 ? { kind: "outputs", text: run.outputs.join(", ") } : { kind: "none", text: "" };
}
