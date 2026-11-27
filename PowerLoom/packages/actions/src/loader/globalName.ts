import ts from "typescript";
import { memberName } from "./memberName";

export const GLOBAL_SCOPES = ["globalThis", "self", "global"];

// The name under which the node may reach a global: a bare identifier, or a member of the global scope.
export function globalName(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node)) {
    return isMemberName(node) ? undefined : node.text;
  }

  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) {
    return undefined;
  }

  const owner = globalName(node.expression);

  return owner !== undefined && GLOBAL_SCOPES.includes(owner) ? memberName(node) : undefined;
}

// An object's own `name` in `a.name`, `{ name: 1 }` or a class member refers to no global.
function isMemberName(node: ts.Identifier): boolean {
  const { parent } = node;
  const namesMember =
    ts.isPropertyAccessExpression(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isPropertyDeclaration(parent) ||
    ts.isPropertySignature(parent) ||
    ts.isMethodDeclaration(parent) ||
    ts.isMethodSignature(parent) ||
    ts.isGetAccessorDeclaration(parent) ||
    ts.isSetAccessorDeclaration(parent) ||
    ts.isEnumMember(parent);

  return namesMember && parent.name === node;
}
