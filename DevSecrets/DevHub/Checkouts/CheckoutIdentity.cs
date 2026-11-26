using DevSecrets.DevHub.Sources;

namespace DevSecrets.DevHub.Checkouts;

// Whether a checkout is of the same repository as a repo's mapped checkout, so another repo's code is never built under
// its name: the same repository on disk (a worktree), the same origin URL, or a shared root commit. It only reads.
public sealed class CheckoutIdentity(SourceGit git)
{
    private const string GitSuffix = ".git";

    public async Task<bool> BelongsToAsync(string folder, string mappedCheckout, CancellationToken cancellationToken) =>
        await IsSameRepositoryAsync(folder, mappedCheckout, cancellationToken)
        || await HasSameOriginAsync(folder, mappedCheckout, cancellationToken)
        || await SharesHistoryAsync(folder, mappedCheckout, cancellationToken);

    private async Task<bool> IsSameRepositoryAsync(string folder, string mapped, CancellationToken cancellationToken)
    {
        var own = await CommonDirAsync(folder, cancellationToken);

        return own is not null && string.Equals(own, await CommonDirAsync(mapped, cancellationToken), StringComparison.OrdinalIgnoreCase);
    }

    private async Task<string?> CommonDirAsync(string folder, CancellationToken cancellationToken)
    {
        var commonDir = await ReadAsync(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir"], cancellationToken);

        return string.IsNullOrEmpty(commonDir) ? null : RealPath.Of(commonDir);
    }

    private async Task<bool> HasSameOriginAsync(string folder, string mapped, CancellationToken cancellationToken)
    {
        var own = await OriginAsync(folder, cancellationToken);

        return own is not null && string.Equals(own, await OriginAsync(mapped, cancellationToken), StringComparison.OrdinalIgnoreCase);
    }

    private async Task<string?> OriginAsync(string folder, CancellationToken cancellationToken)
    {
        var url = (await ReadAsync(folder, ["config", "--get", "remote.origin.url"], cancellationToken))?.TrimEnd('/', '\\');

        if (string.IsNullOrEmpty(url))
            return null;

        return url.EndsWith(GitSuffix, StringComparison.OrdinalIgnoreCase) ? url[..^GitSuffix.Length] : url;
    }

    // The mapped repository holds a first commit of the checkout's branch.
    private async Task<bool> SharesHistoryAsync(string folder, string mapped, CancellationToken cancellationToken)
    {
        var roots = await ReadAsync(folder, ["rev-list", "--max-parents=0", "HEAD"], cancellationToken);
        using var pending = (roots ?? "").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).AsEnumerable().GetEnumerator();
        var isShared = false;

        while (!isShared && pending.MoveNext())
            isShared = await ReadAsync(mapped, ["cat-file", "-e", $"{pending.Current}^{{commit}}"], cancellationToken) is not null;

        return isShared;
    }

    // Null when git fails.
    private async Task<string?> ReadAsync(string folder, string[] arguments, CancellationToken cancellationToken)
    {
        if (!Directory.Exists(folder))
            return null;

        var run = await git.RunAsync(folder, arguments, cancellationToken);

        return run.Succeeded ? run.Output : null;
    }
}
