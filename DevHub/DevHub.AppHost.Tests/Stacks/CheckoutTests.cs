using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using DevHub.AppHost.Tests.Sources;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;
using Microsoft.AspNetCore.Http;

namespace DevHub.AppHost.Tests.Stacks;

// A start that names a checkout on this PC: what is accepted, and the copy DevHub builds from instead of writing there.
public sealed class CheckoutTests : IDisposable
{
    private const string Branch = "feature/mine";

    private readonly StackHarness _harness = new();
    private readonly string _person;

    // A person's clone beside the mapped checkout, on a branch, with uncommitted, untracked, ignored and built files.
    public CheckoutTests()
    {
        var git = _harness.Git;

        File.WriteAllText(Path.Combine(git.HostRepo, ".gitignore"), "obj/\nbin/\nnode_modules/\n*.local.json\n");
        Directory.CreateDirectory(Path.Combine(git.HostRepo, "tools", "bin"));
        File.WriteAllText(Path.Combine(git.HostRepo, "tools", "bin", "run.cmd"), "tracked");
        File.WriteAllText(Path.Combine(git.HostRepo, "gone.txt"), "to be deleted");
        git.Git(git.HostRepo, "add", "-A");

        // Tracked although it is in an ignored build folder: the copy must keep it.
        git.Git(git.HostRepo, "add", "-f", "tools/bin/run.cmd");
        git.Git(git.HostRepo, "commit", "-m", "more", "--quiet", "--no-verify");
        _person = Path.Combine(git.Root, "person");
        git.Git(git.Root, "clone", "--quiet", git.HostRepo, _person);
        git.Git(_person, "checkout", "-b", Branch, "--quiet");
        Write("a.txt", "one\nuncommitted\n");
        Write("new.txt", "untracked");
        Write("api/appsettings.local.json", "ignored");
        Write("api/obj/built.dll", "output");
        Write("api/bin/built.dll", "output");
        Write("web/node_modules/lib/index.js", "installed");
        File.Delete(Path.Combine(_person, "gone.txt"));
    }

    [Fact]
    public async Task The_stack_builds_a_copy_with_the_uncommitted_and_ignored_files_and_without_the_build_outputs()
    {
        var copy = await StartedCopyAsync(_person);

        Assert.StartsWith(CheckoutCopies.RootOf(_harness.Shop), copy);
        Assert.Equal("one\nuncommitted\n", File.ReadAllText(Path.Combine(copy, "a.txt")));
        Assert.Equal("untracked", File.ReadAllText(Path.Combine(copy, "new.txt")));
        Assert.Equal("ignored", File.ReadAllText(Path.Combine(copy, "api", "appsettings.local.json")));
        Assert.Equal("tracked", File.ReadAllText(Path.Combine(copy, "tools", "bin", "run.cmd")));
        Assert.False(File.Exists(Path.Combine(copy, "gone.txt")));
        Assert.False(Directory.Exists(Path.Combine(copy, "api", "obj")));
        Assert.False(Directory.Exists(Path.Combine(copy, "api", "bin")));
        Assert.False(Directory.Exists(Path.Combine(copy, "web", "node_modules")));
    }

    [Fact]
    public async Task The_copy_is_a_repository_of_its_own_on_the_same_branch_commit_and_changes()
    {
        var copy = await StartedCopyAsync(_person);
        var git = _harness.Git;

        Assert.Equal(Branch, git.Git(copy, "branch", "--show-current").Trim());
        Assert.Equal(git.Git(_person, "rev-parse", "HEAD"), git.Git(copy, "rev-parse", "HEAD"));
        Assert.True(Directory.Exists(Path.Combine(copy, ".git")));
        Assert.Equal(git.Git(_person, "status", "--porcelain"), git.Git(copy, "status", "--porcelain"));
    }

    [Fact]
    public async Task The_persons_folder_is_left_exactly_as_it_was_also_after_patches_and_a_build()
    {
        var before = Snapshot(_person);
        var copy = await StartedCopyAsync(_person);

        ApplyPatch(copy);
        File.WriteAllText(Path.Combine(copy, "api", "built-here.dll"), "output");
        await _harness.Stacks.StopAsync(null, null, CancellationToken.None);

        Assert.Equal(before, Snapshot(_person));
    }

    [Fact]
    public async Task The_local_patches_apply_in_the_copy()
    {
        var copy = await StartedCopyAsync(_person);

        ApplyPatch(copy);

        Assert.Equal("patched\nuncommitted\n", File.ReadAllText(Path.Combine(copy, "a.txt")).Replace("\r", ""));
        Assert.StartsWith("S a.txt", _harness.Git.Git(copy, "ls-files", "-v", "a.txt"));
        Assert.StartsWith("H a.txt", _harness.Git.Git(_person, "ls-files", "-v", "a.txt"));
    }

    [Fact]
    public async Task A_worktree_is_a_checkout_too_and_its_repository_is_not_touched()
    {
        var git = _harness.Git;
        var worktree = Path.Combine(git.Root, "person-wt");

        git.Git(_person, "worktree", "add", "--quiet", "-b", "feature/tree", worktree);
        File.WriteAllText(Path.Combine(worktree, "wt.txt"), "mine");
        File.WriteAllText(Path.Combine(worktree, "a.txt"), "one\nuncommitted\n");

        var before = Snapshot(_person);
        var copy = await StartedCopyAsync(worktree, "feature/tree");

        ApplyPatch(copy);

        Assert.Equal("mine", File.ReadAllText(Path.Combine(copy, "wt.txt")));
        Assert.Equal(before, Snapshot(_person));
    }

    [Fact]
    public async Task The_repo_may_be_named_by_its_folder_name()
    {
        var status = await _harness.StartAsync(Request("host", _person));

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(["shop"], _harness.Shop.Desired.Load()!.Repos.Keys);
    }

    [Fact]
    public async Task A_stop_removes_the_copy()
    {
        var copy = await StartedCopyAsync(_person);

        await _harness.Stacks.StopAsync(null, StackHarness.Owner, CancellationToken.None);

        Assert.False(Directory.Exists(copy));
        Assert.Empty(Directory.EnumerateFileSystemEntries(CheckoutCopies.RootOf(_harness.Shop)));
    }

    [Fact]
    public async Task A_failed_start_removes_the_copy()
    {
        _harness.Cli.Failing.Add("api");

        var status = await _harness.StartAsync(Request("shop", _person));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Empty(Directory.EnumerateFileSystemEntries(CheckoutCopies.RootOf(_harness.Shop)));
    }

    [Fact]
    public async Task The_owners_next_start_takes_a_fresh_copy_and_removes_the_old_one()
    {
        var first = await StartedCopyAsync(_person);

        Write("new.txt", "edited since");

        var second = await StartedCopyAsync(_person);

        Assert.NotEqual(first, second);
        Assert.False(Directory.Exists(first));
        Assert.Equal("edited since", File.ReadAllText(Path.Combine(second, "new.txt")));
    }

    [Fact]
    public async Task A_restart_that_can_not_copy_keeps_the_running_stacks_copy()
    {
        var first = await StartedCopyAsync(_person);

        _harness.Options.CopyMaxFiles = 1;

        var status = await _harness.StartAsync(Request("shop", _person));

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(1, status.ExitCode);
        Assert.Contains(status.Output, line => line.Contains("Copying") && line.Contains("unchanged"));
        Assert.True(Directory.Exists(first));
        Assert.Single(Directory.EnumerateDirectories(CheckoutCopies.RootOf(_harness.Shop)));
    }

    [Theory]
    [InlineData("files", "the limit of 2 files")]
    [InlineData("size", "the limit of 1 MB")]
    [InlineData("time", "the limit of 0 seconds")]
    public async Task A_copy_over_a_limit_fails_the_start_and_says_which(string limit, string reason)
    {
        Write("large.bin", new string('x', 2 * 1024 * 1024));
        _harness.Options.CopyMaxFiles = limit == "files" ? 2 : 200_000;
        _harness.Options.CopyMaxMegabytes = limit == "size" ? 1 : 4096;
        _harness.Options.CopyMaxSeconds = limit == "time" ? 0 : 180;

        var status = await _harness.StartAsync(Request("shop", _person));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Contains(status.Output, line => line.Contains($"stopped at {reason}"));
        Assert.Empty(_harness.Cli.Commands);
        Assert.Empty(Directory.EnumerateFileSystemEntries(CheckoutCopies.RootOf(_harness.Shop)));
    }

    [Fact]
    public async Task Output_and_cache_folders_are_left_out_and_counted_while_tracked_ones_stay()
    {
        foreach (var folder in new[] { "packages", ".venv", "dist", ".angular", ".next", "artifacts", "vendor", ".vs", "TestResults" })
            Write($"web/{folder}/cached.txt", "cache");

        var copy = await StartedCopyAsync(_person);
        var output = (await _harness.StatusAsync()).Output;

        Assert.Empty(Directory.EnumerateDirectories(Path.Combine(copy, "web")));
        Assert.True(File.Exists(Path.Combine(copy, "tools", "bin", "run.cmd")));
        Assert.Contains(output, line => line.Contains("left out of the copy") && line.Contains("dist x1") && line.Contains("packages x1") && line.Contains("bin x1"));
    }

    [Fact]
    public async Task A_locked_file_is_skipped_with_a_note_and_the_start_goes_on()
    {
        using var locked = new FileStream(Path.Combine(_person, "new.txt"), FileMode.Open, FileAccess.Read, FileShare.None);

        var copy = await StartedCopyAsync(_person);
        var output = (await _harness.StatusAsync()).Output;

        Assert.False(File.Exists(Path.Combine(copy, "new.txt")));
        Assert.Contains("Files that could not be read (locked or denied), missing in the copy: new.txt", output);
    }

    [Fact]
    public async Task A_checkout_of_another_repository_is_refused_under_this_repos_name()
    {
        var other = Path.Combine(_harness.Git.Root, "other-repo");

        Directory.CreateDirectory(other);
        _harness.Git.Git(other, "init", "--quiet", "-b", Branch);
        File.WriteAllText(Path.Combine(other, "unrelated.txt"), "another history");
        _harness.Git.Git(other, "add", "-A");
        _harness.Git.Git(other, "commit", "-m", "unrelated", "--quiet", "--no-verify");

        await RefusedAsync(Request("shop", other), "is not a checkout of shop");
    }

    [Fact]
    public async Task A_repository_with_the_mapped_checkouts_origin_is_the_same_one_whatever_its_history()
    {
        var other = Path.Combine(_harness.Git.Root, "same-origin");

        _harness.Git.Git(_harness.Git.HostRepo, "remote", "add", "origin", "https://example.invalid/shop.git");
        Directory.CreateDirectory(other);
        _harness.Git.Git(other, "init", "--quiet", "-b", Branch);
        _harness.Git.Git(other, "commit", "--allow-empty", "-m", "squashed", "--quiet", "--no-verify");
        _harness.Git.Git(other, "remote", "add", "origin", "https://example.invalid/Shop/");

        var status = await _harness.StartAsync(Request("shop", other));

        Assert.True(status.Phase == StackPhase.Ready, string.Join('\n', status.Output));
    }

    [Fact]
    public async Task A_worktree_whose_own_git_folder_is_outside_the_root_is_refused()
    {
        using var elsewhere = new TempFolder();
        var worktree = Path.Combine(_harness.Git.Root, "moved-wt");
        var adminDir = Path.Combine(_person, ".git", "worktrees", "moved-wt");
        var moved = Path.Combine(elsewhere.Path, "admin");

        _harness.Git.Git(_person, "worktree", "add", "--quiet", "-b", "feature/moved", worktree);
        Directory.Move(adminDir, moved);
        File.WriteAllText(Path.Combine(moved, "commondir"), Path.Combine(_person, ".git").Replace('\\', '/') + "\n");
        // git marks the file hidden, which a plain write refuses.
        File.SetAttributes(Path.Combine(worktree, ".git"), FileAttributes.Normal);
        File.WriteAllText(Path.Combine(worktree, ".git"), $"gitdir: {moved.Replace('\\', '/')}\n");

        await RefusedAsync(Request("shop", worktree, "feature/moved"), "The repository of");
    }

    [Fact]
    public async Task A_link_in_the_checkout_is_not_followed()
    {
        using var elsewhere = new TempFolder();

        elsewhere.Write("secret.txt", "outside");
        Link(Path.Combine(_person, "link"), elsewhere.Path);

        var copy = await StartedCopyAsync(_person);

        Assert.False(Path.Exists(Path.Combine(copy, "link")));
        Assert.Contains((await _harness.StatusAsync()).Output, line => line.StartsWith("Links left out of the copy: link"));
        Assert.True(File.Exists(Path.Combine(elsewhere.Path, "secret.txt")));
        Directory.Delete(Path.Combine(_person, "link"));
    }

    [Fact]
    public async Task A_checkout_that_holds_the_stack_folder_is_not_copied_into_itself()
    {
        // A checkout of the same repository, at the folder above the stack folder.
        _harness.Git.Git(_harness.Git.Root, "init", "--quiet");
        _harness.Git.Git(_harness.Git.Root, "fetch", "--quiet", _harness.Git.HostRepo, "main");
        _harness.Git.Git(_harness.Git.Root, "update-ref", $"refs/heads/{Branch}", "FETCH_HEAD");
        _harness.Git.Git(_harness.Git.Root, "symbolic-ref", "HEAD", $"refs/heads/{Branch}");
        _harness.Options.ReposRoot = Path.GetDirectoryName(_harness.Git.Root)!;

        var status = await _harness.StartAsync(Request("shop", _harness.Git.Root));

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Contains(status.Output, line => line.Contains("holds DevHub's stack folder"));
    }

    [Fact]
    public async Task A_folder_outside_the_repos_root_is_refused()
    {
        using var elsewhere = new GitFixture();

        await RefusedAsync(Request("shop", elsewhere.HostRepo, "main"), "is outside the repos root");
    }

    [Fact]
    public async Task A_link_inside_the_root_that_leads_outside_is_refused()
    {
        using var elsewhere = new GitFixture();
        var link = Path.Combine(_harness.Git.Root, "looks-inside");

        Link(link, elsewhere.HostRepo);

        await RefusedAsync(Request("shop", link, "main"), "is outside the repos root");
        Directory.Delete(link);
    }

    [Fact]
    public async Task A_worktree_whose_repository_is_outside_the_root_is_refused()
    {
        using var elsewhere = new GitFixture();
        var worktree = Path.Combine(_harness.Git.Root, "wt-of-outside");

        elsewhere.Git(elsewhere.HostRepo, "worktree", "add", "--quiet", "-b", Branch, worktree);

        await RefusedAsync(Request("shop", worktree), "The repository of");
    }

    [Fact]
    public async Task A_set_repos_root_replaces_the_default_one()
    {
        using var root = new TempFolder();

        _harness.Options.ReposRoot = root.Path;

        await RefusedAsync(Request("shop", _person), "is outside the repos root");
    }

    [Fact]
    public async Task Another_branch_than_the_requested_one_is_refused()
    {
        await RefusedAsync(Request("shop", _person, "feature/other"), $"is on branch {Branch}, not on branch feature/other");
    }

    [Fact]
    public async Task A_detached_checkout_is_refused()
    {
        _harness.Git.Git(_person, "checkout", "--detach", "--quiet");

        await RefusedAsync(Request("shop", _person), "detached");
    }

    [Theory]
    [InlineData("api")]
    [InlineData("missing")]
    public async Task A_folder_that_is_not_the_top_of_a_checkout_is_refused(string folder)
    {
        await RefusedAsync(Request("shop", Path.Combine(_person, folder)), folder == "api" ? "not the top folder of a git checkout" : "is no folder");
    }

    [Fact]
    public async Task A_plain_folder_in_the_root_is_refused()
    {
        var plain = Path.Combine(_harness.Git.Root, "plain");

        Directory.CreateDirectory(plain);

        await RefusedAsync(Request("shop", plain), "not the top folder of a git checkout");
    }

    [Fact]
    public async Task A_relative_path_an_unknown_repo_or_no_branch_is_refused()
    {
        await RefusedAsync(Request("shop", "person"), "is no folder on this PC");
        await RefusedAsync(Request("nope", _person), "No checkout of nope");
        await RefusedAsync(Request("shop", _person) with { Branch = null }, "need the branch");
    }

    [Fact]
    public async Task A_repo_named_both_as_a_source_and_a_checkout_is_refused()
    {
        var (bundle, sha) = _harness.Git.MakeRunnerBundle();

        await using var stream = File.OpenRead(bundle);

        var imported = await _harness.Get<SourceImporter>().ImportAsync("shop", _harness.Git.BaseSha, sha, stream, CancellationToken.None);

        Assert.True(imported.IsSuccess, imported.Error);
        await RefusedAsync(Request("shop", _person) with { Sources = [new StackSource("shop", sha)] }, "named twice");
    }

    private static StartStackRequest Request(string repo, string folder, string branch = Branch) =>
        new(["api"], branch, null, StackHarness.Owner, Checkouts: new Dictionary<string, string> { [repo] = folder });

    private async Task<string> StartedCopyAsync(string folder, string branch = Branch)
    {
        var status = await _harness.StartAsync(Request("shop", folder, branch));

        Assert.True(status.Phase == StackPhase.Ready && status.ExitCode == 0, string.Join('\n', status.Output));

        var repos = JsonNode.Parse(_harness.Cli.StartEnvironments[^1]["DEVHUB_REPOS"])!;

        return repos["shop"]!.ToString();
    }

    private async Task RefusedAsync(StartStackRequest request, string reason)
    {
        var result = await _harness.Stacks.StartAsync(request, CancellationToken.None);

        Assert.Equal(StatusCodes.Status400BadRequest, result.StatusCode);
        Assert.Contains(reason, result.Error);
        Assert.False(_harness.Shop.Tracker.HasOperation());
        Assert.Empty(_harness.Cli.Commands);
    }

    // The real patch script over a patch folder of the test's own.
    private void ApplyPatch(string copy)
    {
        var tool = Path.Combine(_harness.Git.Root, "patch-tool");
        var script = Path.Combine(tool, "Use-LocalPatches.ps1");

        Directory.CreateDirectory(Path.Combine(tool, "patches"));
        File.Copy(Path.Combine(ToolFolder.Path, "Use-LocalPatches.ps1"), script, overwrite: true);
        File.WriteAllText(Path.Combine(tool, "patches", "test.patch"), "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,2 +1,2 @@\n-one\n+patched\n uncommitted\n");

        using var process = Process.Start(new ProcessStartInfo("pwsh", ["-NoProfile", "-File", script, "-Repo", copy, "-PatchDir", Path.Combine(tool, "patches")]) { RedirectStandardOutput = true, RedirectStandardError = true })!;
        var output = process.StandardOutput.ReadToEnd() + process.StandardError.ReadToEnd();

        process.WaitForExit();

        Assert.True(process.ExitCode == 0, output);
    }

    // Every file of the folder, its .git included, with its content.
    private static string Snapshot(string folder) =>
        string.Join('\n', Directory.EnumerateFiles(folder, "*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = 0 })
            .Order(StringComparer.Ordinal)
            .Select(file => $"{Path.GetRelativePath(folder, file)} {Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(file)))}"));

    private static void Link(string link, string target)
    {
        using var process = Process.Start(new ProcessStartInfo("cmd", ["/c", "mklink", "/J", link, target]) { RedirectStandardOutput = true, CreateNoWindow = true })!;

        process.StandardOutput.ReadToEnd();
        process.WaitForExit();

        Assert.True(process.ExitCode == 0 && Directory.Exists(link), "The junction was not created.");
    }

    private void Write(string relativePath, string content)
    {
        var path = Path.Combine(_person, relativePath);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }

    public void Dispose() => _harness.Dispose();
}
