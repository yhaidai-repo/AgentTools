type Git = (args: string[]) => Promise<string>;

/** `git add --all` of everything but the folders that hold a repo of their own, tracked (a gitlink) or not: git would otherwise look inside, at a `.git`
 *  and a config the agent wrote, and could run what they name (a filter, a promisor remote's program) with the runner's rights. `git` runs in the work tree.
 *  `skipped` paths are left as the index has them. */
export async function stageAll(git: Git, isIntentToAdd: boolean, skipped: string[] = []): Promise<void> {
  const nested = await embeddedRepos(git);
  const skip = [...nested, ...skipped].map((path) => `:(exclude,literal)${path}`);

  await git(["add", "--all", ...(isIntentToAdd ? ["--intent-to-add"] : []), "--", ".", ...skip]);
}

// The untracked repos (`ls-files --others` names one as a folder, without looking inside) and the gitlinks of the index.
async function embeddedRepos(git: Git): Promise<string[]> {
  const untracked = (await git(["ls-files", "--others", "--exclude-standard", "-z"])).split("\0").filter((name) => name.endsWith("/"));
  const tracked = (await git(["ls-files", "--stage", "-z"])).split("\0").filter((line) => line.startsWith("160000 ")).map((line) => line.slice(line.indexOf("\t") + 1));

  return [...new Set([...untracked, ...tracked])].map((name) => name.replace(/\/$/, ""));
}
