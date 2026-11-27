import { hostProblem } from "../hostProblem";
import type { ActionFile } from "./models/ActionFile";
import type { ActionLookup } from "./models/ActionLookup";
import type { ActionManifest } from "./models/ActionManifest";

// What a well-formed manifest still gets wrong, against its folder and the built-in actions; null when nothing.
export function declarationProblem(manifest: ActionManifest, folderName: string, files: ActionFile[], lookup: ActionLookup): string | null {
  const problems = [
    folderNameProblem(manifest.name, folderName),
    clashProblem(manifest.name, lookup),
    ...manifest.reads.map((name) => readProblem(name, lookup)),
    ...manifest.writes.map((name) => writeProblem(name, lookup)),
    effectProblem(manifest, lookup),
    ...manifest.hosts.map((host) => hostProblem(host)),
    entryProblem(manifest.entry, files),
  ].filter((problem) => problem !== null);

  return problems.length === 0 ? null : problems.join(" ");
}

// One folder per name, so a vault can't hold two actions of the same name.
function folderNameProblem(name: string, folderName: string): string | null {
  return name === folderName ? null : `"name" is "${name}", but the folder is "${folderName}": they must be the same.`;
}

function clashProblem(name: string, lookup: ActionLookup): string | null {
  return lookup.effectOf(name) === null ? null : `"${name}" is already the name of a built-in action.`;
}

function readProblem(name: string, lookup: ActionLookup): string | null {
  const effect = lookup.effectOf(name);

  if (effect === null) {
    return `"reads" lists "${name}", which isn't a built-in action.`;
  }

  return notCallableProblem(name, lookup) ?? (effect === "read" ? null : `"reads" lists "${name}", a ${effect} action: it belongs under "writes".`);
}

function writeProblem(name: string, lookup: ActionLookup): string | null {
  const effect = lookup.effectOf(name);

  if (effect === null) {
    return `"writes" lists "${name}", which isn't a built-in action.`;
  }

  return notCallableProblem(name, lookup) ?? (effect === "read" ? `"writes" lists "${name}", a read action: it belongs under "reads".` : null);
}

// Refused here too, so an action doesn't load and then fail at its first call.
function notCallableProblem(name: string, lookup: ActionLookup): string | null {
  const reason = lookup.refusalOf(name);

  return reason === null ? null : `"${name}" isn't callable from user actions: ${reason}.`;
}

// The effect is what people and the MCP read-only annotation are told, so it may not promise less than the writes do.
function effectProblem({ effect, writes }: ActionManifest, lookup: ActionLookup): string | null {
  if (effect === "read" && writes.length > 0) {
    return `"effect" is "read", but "writes" lists actions: an action that writes is "write" or "destructive".`;
  }

  const destroying = writes.find((name) => lookup.effectOf(name) === "destructive");

  if (effect !== "write" || destroying === undefined) {
    return null;
  }

  return `"effect" is "write", but "writes" lists "${destroying}", a destructive action: the effect must be "destructive".`;
}

function entryProblem(entry: string, files: ActionFile[]): string | null {
  return files.some((file) => file.path === entry) ? null : `"entry" is "${entry}", which isn't a file of the action's folder.`;
}
