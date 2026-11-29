import type { PcCheckoutChoice } from "./models/PcCheckoutChoice";
import type { RepoRow } from "./models/RepoRow";
import { worktreeChoicesOf } from "./pcCheckoutWorktrees";

const DEFAULT_MOUNT = "/repos";

// The checkouts PowerLoom knows for a vault: each enabled local repository (added in Settings → Repositories) is a folder of
// the repos folder, REPOS_ROOT as the PC names it, followed by its git worktrees under that folder. A repo from Azure DevOps or
// GitHub has no checkout there, and without a repos folder no path can be built; the list is empty then and the form falls back
// to typing the path.
export function pcCheckoutChoices(repos: Pick<RepoRow, "kind" | "name" | "excluded">[], reposRoot: string | null | undefined): PcCheckoutChoice[] {
  const root = (reposRoot ?? "").trim().replace(/[\\/]+$/, "");

  if (root === "") {
    return [];
  }

  return repos.filter((row) => row.kind === "local" && !row.excluded).map((row) => ({ label: row.name, path: `${root}/${row.name}` }));
}

// The same list with each repository's worktrees after it, read from its git dir through the repos mount of this server (read-only).
export async function pcCheckoutChoicesWithWorktrees(repos: Pick<RepoRow, "kind" | "name" | "excluded">[], reposRoot: string | null | undefined, mount = DEFAULT_MOUNT): Promise<PcCheckoutChoice[]> {
  const mains = pcCheckoutChoices(repos, reposRoot);
  const folder = { hostRoot: (reposRoot ?? "").trim(), mount: mount.trim() || DEFAULT_MOUNT };
  const worktrees = await Promise.all(mains.map((main) => worktreeChoicesOf(main.label, folder)));

  return mains.flatMap((main, index) => [main, ...worktrees[index]]);
}
