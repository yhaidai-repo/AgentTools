import type { RunSandbox } from "./models/RunSandbox";
import type { SubmoduleSurvey } from "./models/SubmoduleSurvey";

// What the agent needs to know about a copied repo's submodules: the ones copied from the repo cache (at the commit its checkout pins), and the ones that are
// empty because the cache has them uninitialised (the sandbox has no network and no runner fetches a submodule).
export function recordSubmoduleNotes(sandbox: RunSandbox, repo: string, survey: SubmoduleSurvey): void {
  sandbox.submoduleNotes = sandbox.submoduleNotes.filter((note) => !note.startsWith(`${repo}/`));
  sandbox.submoduleNotes.push(...survey.copies.map((copy) => `${repo}/${copy.path}: submodule copied from the repo cache at commit ${copy.commit.slice(0, 12)}, no git of its own.`));
  sandbox.submoduleNotes.push(...survey.copies.filter((copy) => copy.leftOut.length > 0).map((copy) => `${repo}/${copy.path}: ${copy.leftOut.length} file(s) left out of the copy (a secret, a link or too big to check).`));
  sandbox.submoduleNotes.push(...survey.empty.map((path) => `${repo}/${path}: submodule left empty (not initialised in the repo cache; the sandbox has no network). Say so in your result when the work needs it.`));
}
