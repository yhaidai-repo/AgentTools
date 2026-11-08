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
