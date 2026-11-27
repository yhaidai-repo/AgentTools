using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The folder a repo builds a branch from: the branch's worktree, one created for it, or (unless strict) the checkout.
public sealed class BranchWorktrees
{
    private const string WorktreeLine = "worktree ";

    public async Task<HubResult<string>> ResolveAsync(string checkout, string branch, bool strict, Action<string> log, CancellationToken cancellationToken)
    {
        var existing = await FindAsync(checkout, branch, cancellationToken);

        if (existing is not null)
            return HubResult<string>.Ok(existing);

        if (await HasLocalBranchAsync(checkout, branch, cancellationToken))
            return await AddAsync(checkout, branch, ["worktree", "add", PathFor(checkout, branch), branch], cancellationToken);

        if (await HasRemoteBranchAsync(checkout, branch, cancellationToken))
            return await TrackAsync(checkout, branch, cancellationToken);

        if (strict)
            return HubResult<string>.From(HubResult.Invalid($"Branch '{branch}' not found in {checkout}; strict branch mode refuses fallback."));

        log($"{Path.GetFileName(checkout)}: branch '{branch}' not found, using the main checkout");

        return HubResult<string>.Ok(checkout);
    }

    // The same layout as the create-branch skill: <parent>/<repo>-wt/<type>/<name>.
    public static string PathFor(string checkout, string branch)
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(checkout));

        return Path.GetFullPath(Path.Combine(Path.GetDirectoryName(root)!, $"{Path.GetFileName(root)}-wt", branch));
    }

    private static async Task<string?> FindAsync(string checkout, string branch, CancellationToken cancellationToken)
    {
        var listed = await GitCommand.RunAsync(checkout, ["worktree", "list", "--porcelain"], cancellationToken);
        var entry = listed.Output.Replace("\r", "")
            .Split("\n\n")
            .Select(block => block.Split('\n'))
            .FirstOrDefault(lines => lines.Contains($"branch refs/heads/{branch}"));
        var line = entry?.FirstOrDefault(text => text.StartsWith(WorktreeLine, StringComparison.Ordinal));

        return line is null ? null : Path.GetFullPath(line[WorktreeLine.Length..]);
    }

    private static async Task<bool> HasLocalBranchAsync(string checkout, string branch, CancellationToken cancellationToken) =>
        (await GitCommand.RunAsync(checkout, ["show-ref", "--verify", "--quiet", $"refs/heads/{branch}"], cancellationToken)).Succeeded;

    private static async Task<bool> HasRemoteBranchAsync(string checkout, string branch, CancellationToken cancellationToken) =>
        (await GitCommand.RunAsync(checkout, ["ls-remote", "--exit-code", "--heads", "origin", branch], cancellationToken)).Succeeded;

    private static async Task<HubResult<string>> TrackAsync(string checkout, string branch, CancellationToken cancellationToken)
    {
        var fetched = await GitCommand.RunAsync(checkout, ["fetch", "origin", branch], cancellationToken);

        if (!fetched.Succeeded)
            return HubResult<string>.From(HubResult.Failed($"git fetch of {branch} failed in {checkout}: {fetched.Output}"));

        return await AddAsync(checkout, branch, ["worktree", "add", "--track", "-b", branch, PathFor(checkout, branch), $"origin/{branch}"], cancellationToken);
    }

    private static async Task<HubResult<string>> AddAsync(string checkout, string branch, string[] arguments, CancellationToken cancellationToken)
    {
        var added = await GitCommand.RunAsync(checkout, arguments, cancellationToken);

        if (!added.Succeeded)
            return HubResult<string>.From(HubResult.Failed($"git worktree add failed for {branch} in {checkout}: {added.Output}"));

        return HubResult<string>.Ok(PathFor(checkout, branch));
    }
}
