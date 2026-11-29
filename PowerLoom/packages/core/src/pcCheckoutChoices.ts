import type { PcCheckoutChoice } from "./models/PcCheckoutChoice";
import type { RepoRow } from "./models/RepoRow";

// The checkouts PowerLoom knows for a vault: each enabled local repository (added in Settings → Repositories) is a folder of
// the repos folder, REPOS_ROOT as the PC names it. A repo from Azure DevOps or GitHub has no checkout there, and without a
// repos folder no path can be built; the list is empty then and the form falls back to typing the path.
export function pcCheckoutChoices(repos: Pick<RepoRow, "kind" | "name" | "excluded">[], reposRoot: string | null | undefined): PcCheckoutChoice[] {
  const root = (reposRoot ?? "").trim().replace(/[\\/]+$/, "");

  if (root === "") {
    return [];
  }

  return repos.filter((row) => row.kind === "local" && !row.excluded).map((row) => ({ name: row.name, path: `${root}/${row.name}` }));
}
