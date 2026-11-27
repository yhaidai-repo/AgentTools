using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;

namespace DevSecrets.DevHub.Checkouts;

// Reads a person's checkout and says why DevHub may not build from it. It only reads, with SourceGit: the checkout's own
// git settings start no hook and no file-system monitor.
public sealed class CheckoutInspector(SourceGit git, CheckoutIdentity identity)
{
    public async Task<HubResult<CheckoutFolder>> InspectAsync(string hostPath, CheckoutRule rule, CancellationToken cancellationToken)
    {
        if (!Path.IsPathFullyQualified(hostPath) || !Directory.Exists(hostPath))
            return Refuse($"{hostPath} is no folder on this PC (pass its full path).");

        var folder = RealPath.Of(hostPath);

        if (!IsInsideAny(folder, rule.Roots))
            return Refuse($"{hostPath} is outside the repos root ({string.Join(", ", rule.Roots)}).");

        var top = await ReadAsync(folder, ["rev-parse", "--show-toplevel"], cancellationToken);

        if (string.IsNullOrEmpty(top) || !string.Equals(RealPath.Of(top), folder, StringComparison.OrdinalIgnoreCase))
            return Refuse($"{hostPath} is not the top folder of a git checkout.");

        return await InspectRepositoryAsync(hostPath, folder, rule, cancellationToken);
    }

    // A worktree keeps its own git folder inside its repository's, which is where the objects are read from: both must
    // be inside the limit too.
    private async Task<HubResult<CheckoutFolder>> InspectRepositoryAsync(string hostPath, string folder, CheckoutRule rule, CancellationToken cancellationToken)
    {
        var gitDir = await ReadAsync(folder, ["rev-parse", "--absolute-git-dir"], cancellationToken);
        var commonDir = await ReadAsync(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir"], cancellationToken);

        if (!IsFolderInside(gitDir, rule.Roots) || !IsFolderInside(commonDir, rule.Roots))
            return Refuse($"The repository of {hostPath} is outside the repos root ({string.Join(", ", rule.Roots)}).");

        if (!await identity.BelongsToAsync(folder, rule.MappedCheckout, cancellationToken))
            return Refuse($"{hostPath} is not a checkout of {rule.Repo}: it shares no history with {rule.MappedCheckout} and has another origin.");

        return await InspectHeadAsync(hostPath, folder, rule.Branch, RealPath.Of(commonDir!), cancellationToken);
    }

    private async Task<HubResult<CheckoutFolder>> InspectHeadAsync(
        string hostPath,
        string folder,
        string branch,
        string commonDir,
        CancellationToken cancellationToken
    )
    {
        var current = await ReadAsync(folder, ["branch", "--show-current"], cancellationToken);

        if (current != branch)
            return Refuse($"{hostPath} is {(string.IsNullOrEmpty(current) ? "on no branch (detached)" : $"on branch {current}")}, not on branch {branch}.");

        var commit = await ReadAsync(folder, ["rev-parse", "--verify", "HEAD"], cancellationToken);

        if (string.IsNullOrEmpty(commit))
            return Refuse($"{hostPath} has no commit on branch {branch}.");

        return HubResult<CheckoutFolder>.Ok(new CheckoutFolder(folder, branch, commit, commonDir));
    }

    // Null when git fails.
    private async Task<string?> ReadAsync(string folder, string[] arguments, CancellationToken cancellationToken)
    {
        var run = await git.RunAsync(folder, arguments, cancellationToken);

        return run.Succeeded ? run.Output : null;
    }

    private static bool IsFolderInside(string? folder, IReadOnlyList<string> roots) =>
        !string.IsNullOrEmpty(folder) && IsInsideAny(RealPath.Of(folder), roots);

    private static bool IsInsideAny(string folder, IReadOnlyList<string> roots) => roots.Any(root => RealPath.IsInside(folder, root));

    private static HubResult<CheckoutFolder> Refuse(string reason) => HubResult<CheckoutFolder>.From(HubResult.Invalid(reason));
}
