import ts from "typescript";
import { lineProblem } from "./lineProblem";

// A file TypeScript can't parse gives a tree the ban can't be trusted on.
export function parseProblem(source: ts.SourceFile, path: string): string | null {
  const [diagnostic] = ts.createProgram([], { noLib: true, types: [] }).getSyntacticDiagnostics(source);

  if (diagnostic === undefined) {
    return null;
  }

  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");

  return lineProblem(source, path, diagnostic.start ?? 0, `can't be parsed: ${message}`);
}
