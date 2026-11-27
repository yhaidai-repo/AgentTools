import ts from "typescript";
import { memberName } from "./memberName";

// A function's `.constructor` is the one that builds functions from text, under a name the ban doesn't see.
export function constructorReadProblem(node: ts.Node): string | null {
  const read = ts.isBindingElement(node) ? destructuredName(node) : memberName(node);

  return read === "constructor" ? `reads ".constructor", which leads to building code from text.` : null;
}

// The property `const { name: other } = value` or `const { name } = value` takes from the value.
function destructuredName({ parent, propertyName, name }: ts.BindingElement): string | undefined {
  const property = propertyName ?? name;

  if (!ts.isObjectBindingPattern(parent)) {
    return undefined;
  }

  return ts.isIdentifier(property) || ts.isStringLiteralLike(property) ? property.text : undefined;
}
