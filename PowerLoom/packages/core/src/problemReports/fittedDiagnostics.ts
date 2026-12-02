import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";

// The lists that give way first when the diagnostics are too big: the least specific first, the reported runs last.
const TRIMMED_FIRST = ["errors", "failureReports", "tasks", "runs"] as const;

/** The diagnostics within `maxBytes` of JSON, dropping the oldest entries of its lists and saying how many. */
export function fittedDiagnostics(diagnostics: ProblemDiagnostics, maxBytes: number): ProblemDiagnostics {
  let fitted = diagnostics;
  let list = listToTrim(fitted);

  while (list && Buffer.byteLength(JSON.stringify(fitted)) > maxBytes) {
    fitted = { ...fitted, [list]: fitted[list].slice(0, -1), omittedForSize: (fitted.omittedForSize ?? 0) + 1 };
    list = listToTrim(fitted);
  }

  return fitted;
}

function listToTrim(diagnostics: ProblemDiagnostics) {
  return TRIMMED_FIRST.find((list) => diagnostics[list].length > 0);
}
