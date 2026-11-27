import ts from "typescript";
import { CODE_FILE } from "./constants";
import { globalUseProblem } from "./globalUseProblem";
import { importSyntaxProblem } from "./importSyntaxProblem";
import { lineProblem } from "./lineProblem";
import type { ActionFile } from "./models/ActionFile";
import type { SyntaxFinding } from "./models/SyntaxFinding";
import { parseProblem } from "./parseProblem";

const utf8 = new TextDecoder("utf-8", { fatal: true });

// Refuses, in the given code files, the syntax that loads code the module graph doesn't list: `deno bundle` inlines files
// a computed import or require names. This ban is a bundle-time guard, a list of known forms that a script can get
// around while it runs. What bounds a running script is Deno's deny flags: every permission but its declared hosts.
export function syntaxProblem(files: ActionFile[]): string | null {
  const problems = files.filter((file) => CODE_FILE.test(file.path)).map(fileProblem);

  return problems.find((problem) => problem !== null) ?? null;
}

function fileProblem({ path, content }: ActionFile): string | null {
  const text = utf8Text(content);

  // Deno also reads UTF-16, which this check would read as other text.
  if (text === null) {
    return `${path} isn't UTF-8 text.`;
  }

  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

  return bannedSyntaxProblem(source, path) ?? parseProblem(source, path);
}

function bannedSyntaxProblem(source: ts.SourceFile, path: string): string | null {
  const finding = firstFinding(source, false, path);

  return finding === undefined ? null : lineProblem(source, path, finding.node.getStart(source), finding.reason);
}

function utf8Text(content: Buffer): string | null {
  if (content.includes(0)) {
    return null;
  }

  try {
    return utf8.decode(content);
  } catch {
    return null;
  }
}

// Types load nothing, so only their imports are judged: `let task: Function` is allowed.
function firstFinding(node: ts.Node, inType: boolean, path: string): SyntaxFinding | undefined {
  const reason = importSyntaxProblem(node, path) ?? (inType ? null : globalUseProblem(node));

  if (reason !== null) {
    return { node, reason };
  }

  return ts.forEachChild(node, (child) => firstFinding(child, inType || isTypeOnly(child), path));
}

// TypeScript counts `extends X` and `X<Y>` as type nodes, but X is evaluated: only their type arguments are types.
function isTypeOnly(node: ts.Node): boolean {
  return ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node);
}
