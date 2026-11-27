import { sep } from "node:path";
import { pathToFileURL } from "node:url";
import { MAX_ERROR_CHARACTERS } from "./constants";
import type { BuildWorkspace } from "./models/BuildWorkspace";

// A build error as the action's author reads it: files named from the action's folder, not from the temporary copy.
export function readableError(error: string, { actionFolder, root }: BuildWorkspace): string {
  // The action's folder lies in the root, so it is taken out first.
  const named = [actionFolder, root].reduce(withoutFolder, error);

  return named.length <= MAX_ERROR_CHARACTERS ? named : `${named.slice(0, MAX_ERROR_CHARACTERS)}…`;
}

// Deno writes a file as a URL or as a path.
function withoutFolder(text: string, folder: string): string {
  return text.replaceAll(`${pathToFileURL(folder).href}/`, "").replaceAll(`${folder}${sep}`, "");
}
