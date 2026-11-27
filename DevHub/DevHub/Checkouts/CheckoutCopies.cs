using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;
using DevSecrets.DevHub.Stacks;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Checkouts;

// DevHub's own copies of the checkouts a stack builds from, below its stack folder: <stack>/checkouts/<id>/<repo>. The
// person's folder is only read; patches and builds happen in the copy. Each copy is a git repository of its own, on the
// same branch and commit, that borrows the checkout's objects.
public sealed class CheckoutCopies(
    CheckoutInspector inspector,
    ReposRoots roots,
    SourceGit git,
    IOptions<DevHubOptions> options,
    ILogger<CheckoutCopies> logger
)
{
    private const string CopiesFolder = "checkouts";
    private const int IdLength = 8;

    public static string RootOf(ProjectStack stack) => Path.Combine(stack.Project.StackDir, CopiesFolder);

    // The copy's folder. The checkout is inspected again: it may have changed since the request was accepted.
    public async Task<HubResult<string>> CreateAsync(ProjectStack stack, string repo, string hostPath, string branch, CancellationToken cancellationToken)
    {
        var mapped = stack.Repos.FindCheckout(repo);

        if (mapped is null)
            return HubResult<string>.From(HubResult.NotFound($"No checkout of {repo} in map.json repos."));

        var inspected = await inspector.InspectAsync(hostPath, roots.RuleFor(stack, mapped, branch), cancellationToken);

        if (!inspected.IsSuccess)
            return HubResult<string>.From(inspected.ToResult());

        // A copy made inside what is being copied would copy itself without end.
        if (RealPath.IsInside(RealPath.Of(RootOf(stack)), inspected.Value!.Path))
            return HubResult<string>.From(HubResult.Invalid($"{hostPath} holds DevHub's stack folder: it can't be copied there."));

        var copy = Path.Combine(RootOf(stack), Guid.NewGuid().ToString("N")[..IdLength], repo);

        try
        {
            var failure = await FillAsync(stack, inspected.Value!, copy, cancellationToken);

            return failure is null ? HubResult<string>.Ok(copy) : HubResult<string>.From(failure);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return HubResult<string>.From(HubResult.Failed($"Copying {hostPath} failed: {e.Message}"));
        }
    }

    // Removes every copy but those a folder of `keep` is in. One that can't be removed now (a locked file) is left for
    // the next time.
    public void PurgeExcept(ProjectStack stack, IReadOnlyCollection<string> keep)
    {
        if (!Directory.Exists(RootOf(stack)))
            return;

        var unused = Directory.EnumerateDirectories(RootOf(stack))
            .Where(run => !keep.Any(folder => RealPath.IsInside(folder, run)))
            .ToList();

        foreach (var run in unused)
            TryDelete(run);
    }

    private async Task<HubResult?> FillAsync(ProjectStack stack, CheckoutFolder checkout, string copy, CancellationToken cancellationToken)
    {
        var failure = await InitialiseAsync(checkout, copy, cancellationToken);

        if (failure is not null)
            return failure;

        var tracked = await git.RunAsync(checkout.Path, ["ls-files", "-z"], cancellationToken);

        if (!tracked.Succeeded)
            return HubResult.Failed($"git ls-files failed in {checkout.Path}: {tracked.Output}");

        var files = new CheckoutFiles(checkout.Path, copy, FoldersOf(tracked.Output), Limits());
        var report = await Task.Run(() => files.Copy(cancellationToken), cancellationToken);

        return Report(stack, checkout, copy, report);
    }

    private CopyLimits Limits()
    {
        var settings = options.Value;
        var seconds = Math.Min(settings.CopyMaxSeconds, settings.StartTimeoutSeconds);

        return new CopyLimits(settings.CopyMaxMegabytes * 1024L * 1024L, settings.CopyMaxFiles, TimeSpan.FromSeconds(seconds));
    }

    // An incomplete copy would build something else than the checkout holds: a capped one is refused.
    private static HubResult? Report(ProjectStack stack, CheckoutFolder checkout, string copy, CopyReport report)
    {
        foreach (var line in report.Skipped())
            stack.Tracker.AppendOutput(line);

        if (report.CappedBy is not null)
            return HubResult.Failed($"Copying {checkout.Path} stopped at {report.CappedBy}, after {report.Taken}.");

        stack.Tracker.AppendOutput($"Copied {checkout.Path} ({checkout.Branch}, uncommitted and ignored files included; {report.Taken}) to {copy}");

        return null;
    }

    // Never the checkout's own .git: a worktree's would point the copy's git at the person's repository.
    private async Task<HubResult?> InitialiseAsync(CheckoutFolder checkout, string copy, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(copy);

        var failure = await RunAsync(copy, ["init", "--quiet"], cancellationToken);

        if (failure is not null)
            return failure;

        var alternates = Path.Combine(copy, ".git", "objects", "info", "alternates");

        Directory.CreateDirectory(Path.GetDirectoryName(alternates)!);
        await File.WriteAllTextAsync(alternates, Path.Combine(checkout.GitCommonDir, "objects") + "\n", cancellationToken);

        return await RunAsync(copy, ["update-ref", $"refs/heads/{checkout.Branch}", checkout.Commit], cancellationToken)
            ?? await RunAsync(copy, ["symbolic-ref", "HEAD", $"refs/heads/{checkout.Branch}"], cancellationToken)
            ?? await RunAsync(copy, ["read-tree", checkout.Commit], cancellationToken)
            ?? await CopyLineEndingsAsync(checkout, copy, cancellationToken);
    }

    // The checkout's own line ending setting, so unchanged files don't show as changed in the copy.
    private async Task<HubResult?> CopyLineEndingsAsync(CheckoutFolder checkout, string copy, CancellationToken cancellationToken)
    {
        var setting = await git.RunAsync(checkout.Path, ["config", "--local", "--get", "core.autocrlf"], cancellationToken);

        return setting.Succeeded ? await RunAsync(copy, ["config", "core.autocrlf", setting.Output], cancellationToken) : null;
    }

    private async Task<HubResult?> RunAsync(string folder, string[] arguments, CancellationToken cancellationToken)
    {
        var run = await git.RunAsync(folder, arguments, cancellationToken);

        return run.Succeeded ? null : HubResult.Failed($"git {arguments[0]} failed in the copy {folder}: {run.Output}");
    }

    // Every folder (and submodule) that holds a tracked file.
    private static HashSet<string> FoldersOf(string trackedFiles)
    {
        var paths = trackedFiles.Split('\0', StringSplitOptions.RemoveEmptyEntries);

        return paths.SelectMany(WithParents).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    private static IEnumerable<string> WithParents(string path)
    {
        var parts = path.Split('/');

        return Enumerable.Range(1, parts.Length).Select(count => string.Join('/', parts.Take(count)));
    }

    private void TryDelete(string folder)
    {
        try
        {
            SourceFiles.DeleteTree(folder);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(e, "Could not remove the checkout copy {Folder}; a later stop or start removes it", folder);
        }
    }
}
