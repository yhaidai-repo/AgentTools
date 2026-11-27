import type ts from "typescript";

export interface SyntaxFinding {
  node: ts.Node;
  /** What the node does that an action may not, worded to follow the file and line. */
  reason: string;
}
