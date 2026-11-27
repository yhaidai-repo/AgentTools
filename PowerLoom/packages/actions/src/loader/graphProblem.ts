import { SDK_SPECIFIER } from "./constants";
import type { DenoDependency } from "./models/DenoDependency";
import type { DenoGraph } from "./models/DenoGraph";
import type { DenoModule } from "./models/DenoModule";
import type { DenoResolution } from "./models/DenoResolution";

// Checks the module graph of `deno info --json`: an action's own modules import only each other and the SDK. What the SDK
// imports is trusted. Computed imports don't show in the graph; the syntax and bundle checks cover them.
export function graphProblem(graph: DenoGraph, actionFolderUrl: string, sdkEntryUrl: string): string | null {
  const isOwn = (url: string) => url.startsWith(actionFolderUrl);
  const mayBeImported = ({ specifier, error }: DenoResolution) => {
    if (error !== undefined || specifier === undefined) {
      return false;
    }

    const target = graph.redirects?.[specifier] ?? specifier;

    return target === sdkEntryUrl || isOwn(target);
  };

  if (!graph.roots.every(isOwn)) {
    return "The entry isn't a module of the action's folder.";
  }

  const problems = graph.modules
    .filter((module) => isOwn(module.specifier))
    .map((module) => moduleProblem(module, module.specifier.slice(actionFolderUrl.length), mayBeImported));

  return problems.find((problem) => problem !== null) ?? null;
}

function moduleProblem(module: DenoModule, file: string, mayBeImported: (resolution: DenoResolution) => boolean): string | null {
  const refused = dependenciesOf(module).find((dependency) => !resolutionsOf(dependency).every(mayBeImported));

  // The import is judged first: an error of a module may quote the file it couldn't read.
  if (refused !== undefined) {
    return `${file} imports "${refused.specifier}": an action imports only "${SDK_SPECIFIER}" and the files of its own folder.`;
  }

  return module.error === undefined ? null : `${file}: ${module.error}`;
}

function dependenciesOf({ dependencies = [], typesDependency }: DenoModule): DenoDependency[] {
  if (typesDependency === undefined) {
    return dependencies;
  }

  return [...dependencies, { specifier: typesDependency.specifier, type: typesDependency.dependency }];
}

function resolutionsOf({ code, type }: DenoDependency): DenoResolution[] {
  return [code, type].filter((resolution) => resolution !== undefined);
}
