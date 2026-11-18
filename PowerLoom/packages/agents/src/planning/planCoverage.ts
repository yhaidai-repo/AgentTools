import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { RepoSetup } from "@powerloom/core";
import type { BuildCommands, PlanContent } from "@powerloom/db";

const SOLUTION_FILE = /\.(sln|slnx)$/i;

/** What plan approval must not miss (KI-020): the folders of the repo the plan's tasks change that have a solution of their own, which the repo's configured commands do not
 *  name. A root solution need not list them (PVS.Internal's lists no Signals project): their packages are then not restored and their projects not built, and the implementation
 *  stops at the first restore. Notes for the plan's assumptions, one per gap; none when the commands cover the plan. `solutionsIn` names a folder's own solution files. */
export function coverageNotes(content: PlanContent, repo: string, setup: RepoSetup, commands: BuildCommands, checkout: CheckoutFacts): string[] {
  const folders = [...new Set(plannedFiles(content).flatMap(topFolderOf))];
  const uncovered = folders.filter((folder) => !isNamedBySetup(folder, setup, commands) && !checkout.isInRootSolution(folder));
  const gaps = uncovered.flatMap((folder) => folderGap(folder, repo, setup, commands, checkout.solutionsIn(folder)));
  const noBuild = !commands.build && !setup.areas.some((area) => area.build) ? [`${repo} has no build command configured: the implementation can't build or test this plan in the sandbox (Settings → Repositories, or repo_saveCommands).`] : [];

  return [...noBuild, ...gaps];
}

// The folder's projects are restored or built by what the repo already names: its restore target or a command that runs in the folder.
function isNamedBySetup(folder: string, setup: RepoSetup, commands: BuildCommands): boolean {
  const lower = folder.toLowerCase();

  return [setup.restore, commands.build, commands.test].some((text) => {
    const slashed = withForwardSlashes(text ?? "");

    return slashed.includes(`${lower}/`) || slashed.includes(`cd ${lower}`);
  });
}

function withForwardSlashes(text: string): string {
  return text.toLowerCase().split(String.fromCharCode(92)).join("/");
}

function folderGap(folder: string, repo: string, setup: RepoSetup, commands: BuildCommands, solutions: string[]): string[] {
  const area = setup.areas.find((candidate) => candidate.folder.toLowerCase() === folder.toLowerCase());

  if (area) {
    return area.build || area.test ? [] : [`The area ${area.name} (${folder}/) of ${repo} has no build or test command, and the plan changes files there.`];
  }

  if (solutions.length === 0) {
    return [];
  }

  const built = commands.build ? ` (they build with \`${commands.build}\`)` : "";

  return [`The plan changes files under ${folder}/, which has a solution of its own (${solutions.join(", ")}), and ${repo}'s configured commands name no area for it${built}: its packages are not restored and its projects not built. Add the area with repo_saveCommands (folder ${folder}, restore ${folder}/${solutions[0]}, its build and test commands) before approving.`];
}

function plannedFiles(content: PlanContent): string[] {
  return content.plans.flatMap((plan) => plan.tasks.flatMap((task) => task.files));
}

function topFolderOf(file: string): string[] {
  const parts = file.replaceAll("\\", "/").replace(/^\.\//, "").split("/");

  return parts.length > 1 && parts[0].length > 0 ? [parts[0]] : [];
}

/** What the repo's cached checkout says: a folder's own solution files, and whether a solution in the repo's root lists the folder's projects. */
export interface CheckoutFacts {
  solutionsIn(folder: string): string[];
  isInRootSolution(folder: string): boolean;
}

/** The facts of a checkout; none of them hold where the folders aren't readable. */
export function checkoutFacts(checkout: string): CheckoutFacts {
  return { solutionsIn: (folder) => solutionsInCheckout(checkout, folder), isInRootSolution: (folder) => rootSolutionLists(checkout, folder) };
}

function rootSolutionLists(checkout: string, folder: string): boolean {
  const listed = `"${folder.toLowerCase()}/`;

  return solutionsInCheckout(checkout, ".").some((file) => withForwardSlashes(readSolution(join(checkout, file))).includes(listed));
}

function readSolution(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/** The solution files in a folder of the repo's cached checkout; none when the folder isn't readable. */
export function solutionsInCheckout(checkout: string, folder: string): string[] {
  try {
    return readdirSync(join(checkout, folder)).filter((entry) => SOLUTION_FILE.test(entry));
  } catch {
    return [];
  }
}
