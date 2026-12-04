import { access } from "node:fs/promises";
import { join } from "node:path";
import type { RepoRow } from "./models/RepoRow";

const DEFAULT_MOUNT = "/repos";

// The repos a local review can read (KI-043): each local repository, and each Azure DevOps repository whose folder, named like the repo, is in
// the repos folder as this server mounts it (REPOS_MOUNT). The API checks the same folder when the review is added.
export async function reposWithCheckout<T extends Pick<RepoRow, "kind" | "name">>(repos: T[], mount: string | null | undefined = DEFAULT_MOUNT): Promise<T[]> {
  const root = (mount ?? "").trim() || DEFAULT_MOUNT;
  const found = await Promise.all(repos.map((repo) => repo.kind === "local" || hasCheckout(root, repo.name)));

  return repos.filter((_, index) => found[index]);
}

function hasCheckout(root: string, name: string): Promise<boolean> {
  return access(join(root, name, ".git")).then(() => true, () => false);
}
