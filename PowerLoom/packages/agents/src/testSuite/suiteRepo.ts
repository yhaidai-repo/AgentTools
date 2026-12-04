// The repo a planned case belongs to: the one it names, among the repos the run saves to, or the run's only repo. Null when it names none of them and the run has several.
export function repoOfCase(named: string | null | undefined, repos: string[]): string | null {
  if (named?.trim()) {
    return repos.find((repo) => repo.toLowerCase() === named.trim().toLowerCase()) ?? null;
  }

  return repos.length === 1 ? repos[0] : null;
}
