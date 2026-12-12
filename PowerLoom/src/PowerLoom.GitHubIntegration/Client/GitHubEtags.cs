using PowerLoom.GitHubIntegration.Client.Models;

namespace PowerLoom.GitHubIntegration.Client;

// The last open-PR list and its ETag per `vault/owner/repo` (vaults can use different tokens). Bounded: a full cache starts over, which only costs one unconditional call per repo.
public sealed class GitHubEtags
{
    public const int MaxEntries = 500;

    private readonly Dictionary<string, GitHubCachedPullRequests> entries = new(StringComparer.OrdinalIgnoreCase);
    private readonly object gate = new();

    public GitHubCachedPullRequests? Find(string repoKey)
    {
        lock (gate)
        {
            return entries.GetValueOrDefault(repoKey);
        }
    }

    public void Store(string repoKey, GitHubCachedPullRequests cached)
    {
        lock (gate)
        {
            if (entries.Count >= MaxEntries && !entries.ContainsKey(repoKey))
                entries.Clear();

            entries[repoKey] = cached;
        }
    }

    public void Remove(string repoKey)
    {
        lock (gate)
        {
            entries.Remove(repoKey);
        }
    }
}
