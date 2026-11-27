import type { Outcome } from "@powerloom/action-sdk/protocol";
import { IMPORTABLE_FILE } from "./constants";
import type { ActionFile } from "./models/ActionFile";
import type { DenoGraph } from "./models/DenoGraph";

// The files of the action that Deno's graph lists, each as the folder holds it. A file system that ignores case, or
// knows a file by a short name too, would otherwise let a module be a file the checks never read under that name.
export function moduleFiles(graph: DenoGraph, actionFolderUrl: string, files: ActionFile[]): Outcome<ActionFile[]> {
  const held = new Map(files.map((file) => [file.path, file]));
  const paths = graph.modules
    .filter((module) => module.specifier.startsWith(actionFolderUrl))
    .map((module) => decodeURIComponent(module.specifier.slice(actionFolderUrl.length)));
  const unknown = paths.find((path) => !held.has(path) || !IMPORTABLE_FILE.test(path));

  if (unknown !== undefined) {
    return { ok: false, error: `"${unknown}" is imported, but the folder holds no code or JSON file of exactly that name.` };
  }

  return { ok: true, value: paths.flatMap((path) => held.get(path) ?? []) };
}
