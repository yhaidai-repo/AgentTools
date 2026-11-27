import ts from "typescript";
import { specifierProblem } from "./specifierProblem";

// What a node of the file at `path` imports in a way an action may not, or null.
export function importSyntaxProblem(node: ts.Node, path: string): string | null {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return `calls "import()", which an action may not: it uses a static "import".`;
  }

  if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) {
    return `uses "import.${node.name.text}", which an action may not.`;
  }

  if (ts.isExternalModuleReference(node)) {
    return `uses "require", which an action may not: it uses "import … from".`;
  }

  const specifier = importedSpecifier(node);

  if (specifier === undefined) {
    return null;
  }

  return ts.isStringLiteral(specifier) ? specifierProblem(specifier.text, path) : "imports a module whose name isn't written out.";
}

// The module a static import, a re-export or an `import("…")` type names.
function importedSpecifier(node: ts.Node): ts.Node | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }

  if (!ts.isImportTypeNode(node)) {
    return undefined;
  }

  return ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument;
}
