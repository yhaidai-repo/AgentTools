using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Projects;
using DevSecrets.DevHub.Sources;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests.Sources;

public sealed class SourceImportTests : IDisposable
{
    private const string Repo = "demo";

    private readonly GitFixture _git = new();
    private readonly StackRegistry _stacks;
    private readonly StackOperationTracker _tracker;
    private readonly StackFolders _folders;
    private readonly ImportedSources _imported;
    private readonly StackGate _gate;
    private readonly SourceImporter _importer;

    public SourceImportTests()
    {
        var projectDir = Path.Combine(_git.Root, "project");
        var options = Options.Create(new DevHubOptions { ValuesDir = Path.Combine(_git.Root, "values"), ProjectDir = projectDir });

        Directory.CreateDirectory(projectDir);
        File.WriteAllText(Path.Combine(projectDir, "map.json"), "{ \"repos\": { \"" + Repo + "\": \"" + _git.HostRepo.Replace('\\', '/') + "\" } }");
        Environment.SetEnvironmentVariable("LOCAL_STACK_DIR", null);

        _stacks = new StackRegistry(new ProjectLocator(options, new StackFolders(options)), new DevSecretsFiles(options), NullLogger<ImportedSources>.Instance);

        var stack = _stacks.Find(null).Value!;

        _tracker = stack.Tracker;
        _folders = stack.Folders;
        _imported = stack.Imported;
        _gate = stack.Gate;
        _importer = new SourceImporter(_stacks, new SourceGit(_folders), TimeProvider.System);
    }

    [Fact]
    public async Task A_runner_bundle_imports_into_a_clone_DevHub_owns()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        var result = await ImportAsync(bundle, sha);

        Assert.True(result.IsSuccess, result.Error);
        Assert.Equal(sha, _git.Git(result.Value!.Path, "rev-parse", "HEAD").Trim());
        Assert.StartsWith(_folders.SourcesDir, result.Value.Path);
        Assert.Equal("two", File.ReadAllText(Path.Combine(result.Value.Path, "b.txt")));
        Assert.NotNull(_imported.Find(new StackSource(Repo.ToUpperInvariant(), sha)));
    }

    [Fact]
    public async Task A_catalogue_name_in_another_case_is_answered_with_the_map_key()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        var result = await _importer.ImportAsync("DEMO", _git.BaseSha, sha, OpenBundle(bundle), CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error);
        Assert.Equal(Repo, result.Value!.Repo);
    }

    [Fact]
    public async Task The_host_repo_is_unchanged_and_none_of_its_hooks_run()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var before = _git.HostState();

        var result = await ImportAsync(bundle, sha);

        Assert.True(result.IsSuccess, result.Error);
        Assert.Equal(before, _git.HostState());
        Assert.False(File.Exists(_git.HookMarker));
        Assert.DoesNotContain("work", _git.Git(_git.HostRepo, "branch", "--list"));
        Assert.Throws<InvalidOperationException>(() => _git.Git(_git.HostRepo, "cat-file", "-e", $"{sha}^{{commit}}"));
    }

    [Fact]
    public async Task A_corrupt_bundle_is_refused_and_leaves_nothing()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        File.WriteAllBytes(bundle, File.ReadAllBytes(bundle)[..64]);

        var result = await ImportAsync(bundle, sha);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.False(Directory.Exists(_imported.FolderOf(Repo, sha)));
    }

    [Fact]
    public async Task A_bundle_whose_base_is_not_in_the_host_repo_is_refused()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        var result = await _importer.ImportAsync(Repo, new string('a', 40), sha, OpenBundle(bundle), CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.Contains("isn't in your checkout: fetch or pull it on the host, then retry", result.Error);
    }

    [Fact]
    public async Task A_sha_the_bundle_has_no_ref_at_is_refused()
    {
        var (bundle, _) = _git.MakeRunnerBundle();

        var result = await ImportAsync(bundle, new string('b', 40));

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
    }

    [Theory]
    [InlineData("-x", "a")]
    [InlineData("../x", "a")]
    [InlineData("demo", "short")]
    public async Task Names_that_are_not_a_repo_name_and_full_commit_ids_are_refused(string repo, string sha)
    {
        var (bundle, _) = _git.MakeRunnerBundle();

        var result = await _importer.ImportAsync(repo, sha, sha, OpenBundle(bundle), CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
    }

    [Fact]
    public async Task An_unknown_repo_is_not_found()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        var result = await _importer.ImportAsync("other", _git.BaseSha, sha, OpenBundle(bundle), CancellationToken.None);

        Assert.Equal(StatusCodes.Status404NotFound, result.StatusCode);
    }

    [Fact]
    public async Task An_import_is_refused_while_a_stack_is_starting()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        BeginStart();

        var result = await ImportAsync(bundle, sha);

        Assert.Equal(StatusCodes.Status409Conflict, result.StatusCode);
    }

    [Fact]
    public async Task An_import_is_taken_after_a_start_that_failed()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        BeginStart();
        _tracker.CompleteStart(1);

        var result = await ImportAsync(bundle, sha);

        Assert.True(result.IsSuccess);
    }

    [Fact]
    public async Task Purging_removes_the_whole_sources_folder_even_with_read_only_git_files()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        await ImportAsync(bundle, sha);

        Assert.True(_imported.TryPurge());
        Assert.False(Directory.Exists(_folders.SourcesDir));
        Assert.Null(_imported.Find(new StackSource(Repo, sha)));
    }

    [Fact]
    public async Task A_purge_that_hits_a_locked_file_is_reported_not_thrown()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var result = await ImportAsync(bundle, sha);

        using var locked = new FileStream(Path.Combine(result.Value!.Path, "a.txt"), FileMode.Open, FileAccess.Read, FileShare.None);

        Assert.False(_imported.TryPurge());
    }

    [Fact]
    public async Task Imports_of_two_repos_for_one_start_both_survive_and_resolve()
    {
        using var other = new GitFixture();

        File.WriteAllText(Path.Combine(_git.Root, "project", "map.json"), "{ \"repos\": { \"demo\": \"" + _git.HostRepo.Replace('\\', '/') + "\", \"other\": \"" + other.HostRepo.Replace('\\', '/') + "\" } }");

        var (firstBundle, firstSha) = _git.MakeRunnerBundle();
        var (secondBundle, secondSha) = other.MakeRunnerBundle();

        await using var second = File.OpenRead(secondBundle);

        var first = await ImportAsync(firstBundle, firstSha);
        var next = await _importer.ImportAsync("other", other.BaseSha, secondSha, second, CancellationToken.None);

        Assert.True(first.IsSuccess, first.Error);
        Assert.True(next.IsSuccess, next.Error);
        Assert.NotNull(_imported.Find(new StackSource("demo", firstSha)));
        Assert.NotNull(_imported.Find(new StackSource("other", secondSha)));
    }

    [Theory]
    [InlineData(1, false)]
    [InlineData(0, true)]
    [InlineData(-1, true)]
    public async Task The_sources_stay_when_the_stop_script_failed_or_a_stack_still_runs(int exitCode, bool running)
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        await ImportAsync(bundle, sha);

        Assert.False(_imported.PurgeAfterStop(exitCode, running));
        Assert.NotNull(_imported.Find(new StackSource(Repo, sha)));
    }

    [Fact]
    public async Task The_sources_go_when_the_stop_script_succeeded_and_no_stack_runs()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        await ImportAsync(bundle, sha);

        Assert.True(_imported.PurgeAfterStop(0, false));
        Assert.False(Directory.Exists(_folders.SourcesDir));
    }

    [Fact]
    public async Task A_purge_removes_a_junction_without_touching_what_it_points_to()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var result = await ImportAsync(bundle, sha);
        var outside = Path.Combine(_git.Root, "outside");
        var survivor = Path.Combine(outside, "keep.txt");
        var link = Path.Combine(result.Value!.Path, "link");

        Directory.CreateDirectory(outside);
        File.WriteAllText(survivor, "keep");
        File.SetAttributes(survivor, FileAttributes.ReadOnly);

        if (!TryCreateDirectoryLink(link, outside))
            return;

        Assert.True(_imported.TryPurge());
        Assert.False(Directory.Exists(_folders.SourcesDir));
        Assert.True(File.Exists(survivor));
        Assert.True(File.GetAttributes(survivor).HasFlag(FileAttributes.ReadOnly));

        File.SetAttributes(survivor, FileAttributes.Normal);
    }

    [Fact]
    public async Task An_import_whose_worktree_is_not_at_the_sha_is_not_found()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var result = await ImportAsync(bundle, sha);

        _git.Git(result.Value!.Path, "checkout", "--detach", "--quiet", _git.BaseSha);

        Assert.Null(_imported.Find(new StackSource(Repo, sha)));
    }

    private static bool TryCreateDirectoryLink(string link, string target)
    {
        try
        {
            Directory.CreateSymbolicLink(link, target);

            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return TryCreateJunction(link, target);
        }
    }

    private static bool TryCreateJunction(string link, string target)
    {
        if (!OperatingSystem.IsWindows())
            return false;

        using var process = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("cmd", ["/c", "mklink", "/J", link, target]) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true });

        process!.StandardOutput.ReadToEnd();
        process.WaitForExit();

        return process.ExitCode == 0 && Directory.Exists(link);
    }

    [Fact]
    public async Task An_import_removes_folders_older_than_an_hour_and_keeps_newer_ones()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var old = Path.Combine(_folders.SourcesDir, "old-123456789abc");
        var recent = Path.Combine(_folders.SourcesDir, "recent-123456789abc");

        Directory.CreateDirectory(old);
        Directory.CreateDirectory(recent);
        Directory.SetCreationTimeUtc(old, DateTime.UtcNow.AddHours(-2));

        await ImportAsync(bundle, sha);

        Assert.False(Directory.Exists(old));
        Assert.True(Directory.Exists(recent));
    }

    [Fact]
    public async Task A_running_stack_takes_an_import_and_keeps_the_old_folders_it_builds_from()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();
        var used = _imported.FolderOf(Repo, new string('d', 40));
        var unused = Path.Combine(_folders.SourcesDir, "old-123456789abc");

        Directory.CreateDirectory(used);
        Directory.CreateDirectory(unused);
        Directory.SetCreationTimeUtc(used, DateTime.UtcNow.AddHours(-2));
        Directory.SetCreationTimeUtc(unused, DateTime.UtcNow.AddHours(-2));
        _stacks.Find(null).Value!.Desired.Save(new DesiredStack { Sources = [new StackSource(Repo, new string('d', 40))] });
        BeginStart();
        _tracker.CompleteStart(0);

        var result = await ImportAsync(bundle, sha);

        Assert.True(result.IsSuccess, result.Error);
        Assert.True(Directory.Exists(used));
        Assert.False(Directory.Exists(unused));
    }

    [Fact]
    public async Task An_import_for_an_unknown_project_is_not_found()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        var result = await _importer.ImportAsync(Repo, _git.BaseSha, sha, OpenBundle(bundle), CancellationToken.None, "nope");

        Assert.Equal(StatusCodes.Status404NotFound, result.StatusCode);
    }

    [Fact]
    public async Task An_import_waits_while_a_start_or_stop_holds_the_gate()
    {
        var (bundle, sha) = _git.MakeRunnerBundle();

        await _gate.WaitAsync(CancellationToken.None);

        var import = ImportAsync(bundle, sha);

        await Task.Delay(300);

        Assert.False(import.IsCompleted);

        _gate.Release();

        Assert.True((await import).IsSuccess);
    }

    [Fact]
    public async Task A_bundle_based_on_a_commit_only_the_remote_has_is_taken_without_touching_the_host()
    {
        var (bundle, sha, newBase) = _git.MakeBundleBasedOnNewerRemote();
        var before = _git.HostState();

        await using var stream = File.OpenRead(bundle);

        var result = await _importer.ImportAsync(Repo, newBase, sha, stream, CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error);
        Assert.Equal("newer", File.ReadAllText(Path.Combine(result.Value!.Path, "c.txt")));
        Assert.Equal(before, _git.HostState());
        Assert.Throws<InvalidOperationException>(() => _git.Git(_git.HostRepo, "cat-file", "-e", $"{newBase}^{{commit}}"));
        Assert.False(File.Exists(_git.HookMarker));
    }

    [Fact]
    public async Task A_bundle_over_the_size_limit_is_refused_and_leaves_nothing()
    {
        var limited = new SourceImporter(_stacks, new SourceGit(_folders), TimeProvider.System) { MaxBytes = 10 };
        var sha = new string('c', 40);

        var result = await limited.ImportAsync(Repo, _git.BaseSha, sha, new MemoryStream(new byte[100]), CancellationToken.None);

        Assert.Equal(StatusCodes.Status413PayloadTooLarge, result.StatusCode);
        Assert.False(Directory.Exists(_imported.FolderOf(Repo, sha)));
    }

    [Fact]
    public async Task A_write_failure_is_a_failed_result_and_leaves_nothing()
    {
        var sha = new string('c', 40);

        var result = await _importer.ImportAsync(Repo, _git.BaseSha, sha, new DiskFullStream(), CancellationToken.None);

        Assert.Equal(StatusCodes.Status500InternalServerError, result.StatusCode);
        Assert.False(Directory.Exists(_imported.FolderOf(Repo, sha)));
    }

    [Fact]
    public async Task A_git_that_times_out_is_a_failed_run()
    {
        var run = await new SourceGit(_folders) { Timeout = TimeSpan.Zero }.RunAsync(_git.HostRepo, ["status"], CancellationToken.None);

        Assert.False(run.Succeeded);
        Assert.Contains("timed out", run.Output);
    }

    public void Dispose()
    {
        foreach (var stream in _open)
            stream.Dispose();

        _git.Dispose();
    }

    private readonly List<Stream> _open = [];

    private void BeginStart() =>
        _tracker.TryBegin(new StackOperation(StackPhase.Starting, ["web"], null, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(5), null, "owner"), out _);

    private Stream OpenBundle(string bundle)
    {
        var stream = File.OpenRead(bundle);

        _open.Add(stream);

        return stream;
    }

    private async Task<HubResult<ImportedSource>> ImportAsync(string bundle, string sha)
    {
        await using var stream = File.OpenRead(bundle);

        return await _importer.ImportAsync(Repo, _git.BaseSha, sha, stream, CancellationToken.None);
    }
}
