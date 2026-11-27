using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Which folders replace the checkouts for a stack: imported commits, copies of the named checkouts, and for a branch a
// worktree of every other repo its resources are in.
public sealed class RepoRoots(BranchWorktrees worktrees, CheckoutCopies copies)
{
    public async Task<HubResult<DesiredStack>> ResolveAsync(
        ProjectStack stack,
        StackManifest manifest,
        DesiredStack desired,
        IReadOnlyList<ImportedSource> sources,
        CancellationToken cancellationToken
    )
    {
        var repos = new Dictionary<string, string>(desired.Repos);

        foreach (var source in sources)
            repos[source.Repo] = source.Path;

        var failure = await AddCopiesAsync(stack, desired, repos, cancellationToken)
            ?? await AddWorktreesAsync(stack, manifest, desired, repos, cancellationToken);

        return failure is null ? HubResult<DesiredStack>.Ok(desired with { Repos = repos }) : HubResult<DesiredStack>.From(failure);
    }

    // A repo that already has its copy keeps it.
    private async Task<HubResult?> AddCopiesAsync(ProjectStack stack, DesiredStack desired, Dictionary<string, string> repos, CancellationToken cancellationToken)
    {
        using var pending = desired.Checkouts.Where(checkout => !repos.ContainsKey(checkout.Key)).ToList().AsEnumerable().GetEnumerator();
        HubResult? failure = null;

        while (failure is null && pending.MoveNext())
            failure = await AddCopyAsync(stack, desired, pending.Current, repos, cancellationToken);

        return failure;
    }

    private async Task<HubResult?> AddCopyAsync(
        ProjectStack stack,
        DesiredStack desired,
        KeyValuePair<string, string> checkout,
        Dictionary<string, string> repos,
        CancellationToken cancellationToken
    )
    {
        var copy = await copies.CreateAsync(stack, checkout.Key, checkout.Value, desired.Branch!, cancellationToken);

        if (!copy.IsSuccess)
            return copy.ToResult();

        repos[checkout.Key] = copy.Value!;

        return null;
    }

    private async Task<HubResult?> AddWorktreesAsync(
        ProjectStack stack,
        StackManifest manifest,
        DesiredStack desired,
        Dictionary<string, string> repos,
        CancellationToken cancellationToken
    )
    {
        using var pending = BranchRepos(manifest, desired, repos).ToList().AsEnumerable().GetEnumerator();
        HubResult? failure = null;

        while (failure is null && pending.MoveNext())
            failure = await AddWorktreeAsync(repos, pending.Current, manifest.Repos[pending.Current], desired, stack.Tracker.AppendOutput, cancellationToken);

        return failure;
    }

    // Adds the branch's folder of a repo, unless it is the checkout itself. Answers why none was found, or null.
    private async Task<HubResult?> AddWorktreeAsync(
        Dictionary<string, string> repos,
        string repo,
        string checkout,
        DesiredStack desired,
        Action<string> log,
        CancellationToken cancellationToken
    )
    {
        var root = await worktrees.ResolveAsync(checkout, desired.Branch!, desired.StrictBranch, log, cancellationToken);

        if (!root.IsSuccess)
            return root.ToResult();

        AddUnlessCheckout(repos, repo, root.Value!, checkout);

        return null;
    }

    private static IEnumerable<string> BranchRepos(StackManifest manifest, DesiredStack desired, Dictionary<string, string> resolved)
    {
        if (desired.Branch is null)
            return [];

        return desired.Resources
            .Select(name => manifest.Resources[name].Repo)
            .OfType<string>()
            .Distinct()
            .Where(repo => manifest.Repos.ContainsKey(repo) && !resolved.ContainsKey(repo));
    }

    private static void AddUnlessCheckout(Dictionary<string, string> repos, string repo, string root, string checkout)
    {
        if (!string.Equals(Path.GetFullPath(root), Path.GetFullPath(checkout), StringComparison.OrdinalIgnoreCase))
            repos[repo] = root;
    }
}
