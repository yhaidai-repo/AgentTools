namespace DevSecrets.DevHub.Models;

// An imported commit: the repo's map.json key, the commit, and the detached worktree of DevHub's own clone that holds it.
public sealed record ImportedSource(string Repo, string Sha, string Path);
