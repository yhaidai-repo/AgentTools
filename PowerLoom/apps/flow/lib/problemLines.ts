import { isLoopProblem } from "@powerloom/core/src/flowLoops";

// A command's refusal comes as one text; zod's prettified errors put one problem per line.
export function problemLines(error: string): string[] {
  const lines = error.split("\n").map((line) => line.replace(/^[✖→\s]+/, "").trim()).filter(Boolean);

  return lines.length > 0 ? lines : [error];
}

// The message of a refusal that is one problem (a version conflict, a flow that still runs), shown in a notice; null for
// a list of validation problems, which is shown as a list.
export function singleProblem(error: string): string | null {
  const lines = problemLines(error);

  return lines.length === 1 ? lines[0] : null;
}

// The save rules about an orchestrated flow's entry, as core (and the backend) word them: each names an orchestrated flow.
function isEntryProblem(message: string): boolean {
  return /\borchestrated flow\b/.test(message);
}

// A problem about the cards as they are drawn, which the pipeline keeps in sight while they are put right.
function isCanvasProblem(message: string): boolean {
  return isLoopProblem(message) || isEntryProblem(message);
}

/**
 * The problem lines with the cards' ids replaced by what the cards show ("Reviewer (code-review)"): the API names nodes and calls by
 * the ids the definition holds, which are made up. A call ("Edge "e3": the call from …") is named by its two cards, so the edge's id is
 * dropped from every problem, also when several are joined in one text. `cards` maps a node id to its words.
 */
export function namedProblems(lines: readonly string[], cards: ReadonlyMap<string, string>): string[] {
  return lines.flatMap((line) => line.split("\n")).map((line) => capitalised(line.replace(/(^|[;.] )Edge "[^"]*": (.)/g, (_whole, lead: string, first: string) => lead + first.toUpperCase()).replace(/\bEdge "[^"]*" (?=leads into )/g, "A connection ").replace(/"([^"]+)"/g, (whole, id: string) => (cards.has(id) ? `"${cards.get(id)}"` : whole))));
}

/**
 * How a refused save is shown: a refusal that is one problem unrelated to the cards is a notice (`notice`); every other, and any
 * problem about a loop (core's isLoopProblem, which the rules' own wording defines) or an orchestrated flow's entry, is a list
 * on the pipeline (`problems`).
 */
export function saveRefusalOf(error: string, cards: ReadonlyMap<string, string>): { problems: string[]; notice: string | null } {
  const single = singleProblem(error);

  if (single !== null && !isCanvasProblem(single)) {
    return { problems: [], notice: single };
  }

  return { problems: namedProblems(problemLines(error), cards), notice: null };
}

function capitalised(line: string): string {
  return line.charAt(0).toUpperCase() + line.slice(1);
}
