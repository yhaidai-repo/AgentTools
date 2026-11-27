import ts from "typescript";

// The member an expression reads when it is written out: `a.name` or `a["name"]`.
export function memberName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) {
    return node.name.text;
  }

  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return node.argumentExpression.text;
  }

  return undefined;
}
