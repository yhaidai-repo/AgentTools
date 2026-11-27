import ts from "typescript";
import { constructorReadProblem } from "./constructorReadProblem";
import { GLOBAL_SCOPES, globalName } from "./globalName";
import { memberName } from "./memberName";

// What loads or builds code from a value, which no check of the files could follow. `process` is Node's global, which
// Deno has too: its `getBuiltinModule` loads modules without an import.
const BANNED = new Set(["require", "eval", "Function", "Worker", "process"]);
const CODE_LOADERS = new Set(["Command", "run", "dlopen", "spawn", "spawnAndWait", "spawnSync"]);
// Used only with the member written out, so no banned member can be reached through another name.
const NAMED_MEMBERS_ONLY = new Set([...GLOBAL_SCOPES, "Deno"]);

export function globalUseProblem(node: ts.Node): string | null {
  return constructorReadProblem(node) ?? codeLoaderProblem(node) ?? namedGlobalProblem(node);
}

function codeLoaderProblem(node: ts.Node): string | null {
  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) {
    return null;
  }

  const member = memberName(node);

  if (member === undefined || !CODE_LOADERS.has(member) || globalName(node.expression) !== "Deno") {
    return null;
  }

  return `uses "Deno.${member}", which starts a program or loads code.`;
}

function namedGlobalProblem(node: ts.Node): string | null {
  const name = globalName(node);

  if (name === undefined) {
    return null;
  }

  if (BANNED.has(name)) {
    return `uses "${name}", which an action may not: it imports its own files with "import" and builds no code at run time.`;
  }

  if (NAMED_MEMBERS_ONLY.has(name) && !isNamedMemberObject(node)) {
    return `uses "${name}" as a value: write the member out, as in "${name}.member".`;
  }

  return null;
}

function isNamedMemberObject(node: ts.Node): boolean {
  const { parent } = node;
  const isObject = (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === node;

  return isObject && memberName(parent) !== undefined;
}
