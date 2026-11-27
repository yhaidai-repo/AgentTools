import type ts from "typescript";

export function lineProblem(source: ts.SourceFile, path: string, position: number, reason: string): string {
  const { line } = source.getLineAndCharacterOfPosition(position);

  return `${path} line ${line + 1} ${reason}`;
}
