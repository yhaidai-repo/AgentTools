using System.Text.RegularExpressions;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Sources;

// Takes a git bundle of a branch that exists only in PowerLoom's runner cache into a clone DevHub owns. The host repo is only
// read (its objects are borrowed through alternates); no git command here writes to it, and none runs hooks.
public sealed partial class SourceImporter(
    LocalRepoBranches repos,
    ImportedSources imported,
    SourceGit git,
    StackOperationTracker tracker,
    IStackProbe probe,
    StackGate gate,
    TimeProvider time
)
{
    public const long MaxBundleBytes = 256L * 1024 * 1024;

    // Imports older than this belong to a start that never came.
    private static readonly TimeSpan StaleAfter = TimeSpan.FromHours(1);

    private const string FetchedRefs = "refs/powerloom/bundle";
    private const string BaseRef = "refs/powerloom/base";

    public long MaxBytes { get; init; } = MaxBundleBytes;

    public async Task<HubResult<ImportedSource>> ImportAsync(string repo, string baseSha, string sha, Stream bundle, CancellationToken cancellation)
    {
        var invalid = ValidateNames(repo, baseSha, sha);

        if (invalid is not null)
            return Fail(invalid);

        var checkout = repos.FindCheckout(repo);

        if (checkout is null)
            return Fail(HubResult.NotFound($"No checkout of {repo} in map.json repos."));

        await gate.WaitAsync(cancellation);

        try
        {
            return await ImportWhenIdleAsync(checkout, baseSha, sha, bundle, cancellation);
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<HubResult<ImportedSource>> ImportWhenIdleAsync(RepoCheckout checkout, string baseSha, string sha, Stream bundle, CancellationToken cancellation)
    {
        if (tracker.IsInUse() || await probe.IsRunningAsync(cancellation))
            return Fail(HubResult.Conflict("A stack is running, starting or stopping. Stop it first (DELETE /stack)."));

        imported.PurgeStale(StaleAfter, time.GetUtcNow());

        var folder = imported.FolderOf(checkout.Key, sha);
        var succeeded = false;

        try
        {
            var result = await ImportIntoAsync(checkout, folder, baseSha, sha, bundle, cancellation);

            succeeded = result.IsSuccess;

            return result;
        }
        finally
        {
            if (!succeeded)
                imported.TryRemove(folder);
        }
    }

    private async Task<HubResult<ImportedSource>> ImportIntoAsync(RepoCheckout checkout, string folder, string baseSha, string sha, Stream bundle, CancellationToken cancellation)
    {
        var tree = ImportedSources.TreeOf(folder);

        if (tree.Contains(','))
            return Fail(HubResult.Failed($"The stack folder path has a comma ({tree}); the stack scripts can't take it."));

        try
        {
            var failure = await RunStepsAsync(checkout, folder, baseSha, sha, bundle, cancellation);

            return failure is null ? HubResult<ImportedSource>.Ok(new ImportedSource(checkout.Key, sha, tree)) : Fail(failure);
        }
        catch (IOException e)
        {
            return Fail(HubResult.Failed($"Writing the import failed: {e.Message}"));
        }
    }

    private async Task<HubResult?> RunStepsAsync(RepoCheckout checkout, string folder, string baseSha, string sha, Stream bundle, CancellationToken cancellation)
    {
        var clone = ImportedSources.CloneOf(folder);
        var bundleFile = Path.Combine(folder, "import.bundle");
        var steps = new Func<Task<HubResult?>>[]
        {
            () => WriteBundleAsync(bundle, bundleFile, cancellation),
            () => CreateCloneAsync(checkout, clone, cancellation),
            () => VerifyAndFetchAsync(checkout, clone, bundleFile, baseSha, sha, cancellation),
            () => AddWorktreeAsync(clone, ImportedSources.TreeOf(folder), sha, cancellation),
        };

        // The same commit imported again starts clean.
        imported.TryRemove(folder);
        Directory.CreateDirectory(folder);

        foreach (var step in steps)
        {
            var failure = await step();

            if (failure is not null)
                return failure;
        }

        File.Delete(bundleFile);

        return null;
    }

    private async Task<HubResult?> WriteBundleAsync(Stream bundle, string file, CancellationToken cancellation)
    {
        try
        {
            await using var output = File.Create(file);
            await CopyLimitedAsync(bundle, output, MaxBytes, cancellation);

            return null;
        }
        catch (Exception e) when (e is InvalidDataException or BadHttpRequestException)
        {
            return HubResult.TooLarge($"The bundle is over {MaxBytes / (1024 * 1024)} MB.");
        }
    }

    private static async Task CopyLimitedAsync(Stream input, Stream output, long limit, CancellationToken cancellation)
    {
        var buffer = new byte[81920];
        long total = 0;
        int read;

        while ((read = await input.ReadAsync(buffer, cancellation)) > 0)
        {
            total += read;

            if (total > limit)
                throw new InvalidDataException("too large");

            await output.WriteAsync(buffer.AsMemory(0, read), cancellation);
        }
    }

    // An empty bare repo that reads the host repo's objects through objects/info/alternates (what clone --reference writes), so a bundle's
    // prerequisites resolve without copying the host's history and without any write to the host.
    private async Task<HubResult?> CreateCloneAsync(RepoCheckout checkout, string clone, CancellationToken cancellation)
    {
        var init = await git.RunAsync(Path.GetDirectoryName(clone)!, ["init", "--bare", "--quiet", clone], cancellation);

        if (!init.Succeeded)
            return HubResult.Failed($"git init failed: {init.Output}");

        var common = await git.RunAsync(checkout.Path, ["rev-parse", "--path-format=absolute", "--git-common-dir"], cancellation);

        if (!common.Succeeded)
            return HubResult.NotFound($"{checkout.Key} at {checkout.Path} is not a git repository: {Short(common.Output)}");

        var objects = Path.Combine(common.Output.Trim(), "objects");

        await File.WriteAllTextAsync(Path.Combine(clone, "objects", "info", "alternates"), objects + "\n", cancellation);

        return null;
    }

    private async Task<HubResult?> VerifyAndFetchAsync(RepoCheckout checkout, string clone, string bundleFile, string baseSha, string sha, CancellationToken cancellation)
    {
        var missingBase = await EnsureBaseAsync(checkout, clone, baseSha, cancellation);

        if (missingBase is not null)
            return missingBase;

        var verified = await git.RunAsync(clone, ["bundle", "verify", bundleFile], cancellation);

        if (!verified.Succeeded)
            return HubResult.Invalid($"The bundle does not verify against the checkout: {Short(verified.Output)}");

        var fetched = await git.RunAsync(clone, ["fetch", "--no-tags", "--quiet", bundleFile, $"+refs/*:{FetchedRefs}/*"], cancellation);

        if (!fetched.Succeeded)
            return HubResult.Invalid($"The bundle could not be taken: {Short(fetched.Output)}");

        return await RequireTipAsync(clone, sha, cancellation);
    }

    // The host checkout can be behind origin: the base is then fetched from the host's remote into DevHub's clone, never into the host.
    // No credentials are offered to the remote: a base it won't give anonymously is for the user to bring into the host checkout.
    private async Task<HubResult?> EnsureBaseAsync(RepoCheckout checkout, string clone, string baseSha, CancellationToken cancellation)
    {
        if (await HasCommitAsync(clone, baseSha, cancellation))
            return null;

        var remote = await git.RunAsync(checkout.Path, ["config", "--get", "remote.origin.url"], cancellation);

        if (remote.Succeeded && remote.Output.Length > 0)
            await FetchBaseAsync(clone, ResolveRemote(checkout.Path, remote.Output), baseSha, cancellation);

        return await HasCommitAsync(clone, baseSha, cancellation) ? null : BaseMissing(baseSha);
    }

    private static HubResult BaseMissing(string baseSha) => HubResult.Invalid($"the base {baseSha} isn't in your checkout: fetch or pull it on the host, then retry");

    private async Task FetchBaseAsync(string clone, string remote, string baseSha, CancellationToken cancellation) =>
        await git.RunAsync(clone, ["fetch", "--no-tags", "--quiet", "--", remote, $"+{baseSha}:{BaseRef}"], cancellation);

    // A relative url in the host's config is relative to the host checkout.
    private static string ResolveRemote(string checkoutPath, string url)
    {
        var local = Path.Combine(checkoutPath, url.Trim());

        return Directory.Exists(local) ? Path.GetFullPath(local) : url.Trim();
    }

    private async Task<bool> HasCommitAsync(string clone, string sha, CancellationToken cancellation)
    {
        var run = await git.RunAsync(clone, ["cat-file", "-e", $"{sha}^{{commit}}"], cancellation);

        return run.Succeeded;
    }

    private async Task<HubResult?> RequireTipAsync(string clone, string sha, CancellationToken cancellation)
    {
        var tips = await git.RunAsync(clone, ["for-each-ref", "--format=%(objectname)", FetchedRefs], cancellation);
        var isTip = tips.Output.Split('\n').Select(line => line.Trim()).Contains(sha, StringComparer.OrdinalIgnoreCase);

        return isTip ? null : HubResult.Invalid($"The bundle has no ref at {sha}.");
    }

    private async Task<HubResult?> AddWorktreeAsync(string clone, string tree, string sha, CancellationToken cancellation)
    {
        var added = await git.RunAsync(clone, ["worktree", "add", "--detach", "--force", tree, sha], cancellation);

        return added.Succeeded ? null : HubResult.Failed($"git worktree add failed: {Short(added.Output)}");
    }

    private static HubResult? ValidateNames(string repo, string baseSha, string sha)
    {
        if (!RepoName().IsMatch(repo ?? ""))
            return HubResult.Invalid($"Invalid repo name: {repo}");

        if (!FullSha().IsMatch(baseSha ?? "") || !FullSha().IsMatch(sha ?? ""))
            return HubResult.Invalid("base and sha must be full 40-character commit ids.");

        return null;
    }

    private static HubResult<ImportedSource> Fail(HubResult failure) => HubResult<ImportedSource>.From(failure);

    private static string Short(string text) => text.Length > 300 ? text[..300] : text;

    // Used as a folder name and passed to git as an argument: no leading '-', no path characters.
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._-]*$")]
    private static partial Regex RepoName();

    [GeneratedRegex(@"^[0-9a-f]{40}$", RegexOptions.IgnoreCase)]
    private static partial Regex FullSha();
}
