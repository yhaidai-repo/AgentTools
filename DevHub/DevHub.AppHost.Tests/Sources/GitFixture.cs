using System.Diagnostics;
using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Sources;

// A real host repo (a temp folder with one commit and planted hooks) and the means to bundle a new branch of it.
internal sealed class GitFixture : IDisposable
{
    private readonly TempFolder _folder = new();

    public GitFixture()
    {
        HostRepo = System.IO.Path.Combine(_folder.Path, "host");
        Directory.CreateDirectory(HostRepo);
        Git(HostRepo, "init", "-b", "main", "--quiet");
        File.WriteAllText(System.IO.Path.Combine(HostRepo, "a.txt"), "one");
        Commit(HostRepo, "base");
        BaseSha = Git(HostRepo, "rev-parse", "HEAD").Trim();
        PlantHooks();
    }

    public string Root => _folder.Path;

    public string HostRepo { get; }

    public string BaseSha { get; }

    public string HookMarker => System.IO.Path.Combine(_folder.Path, "hook-ran.txt");

    // The runner's side: a second clone (the "runner cache") with a branch that exists only there, bundled the way the runner does.
    public (string Bundle, string Sha) MakeRunnerBundle()
    {
        var runner = System.IO.Path.Combine(_folder.Path, "runner");

        Git(_folder.Path, "clone", "--quiet", HostRepo, runner);
        Git(runner, "checkout", "-b", "work", "--quiet");
        File.WriteAllText(System.IO.Path.Combine(runner, "b.txt"), "two");
        Commit(runner, "work");

        var bundle = System.IO.Path.Combine(_folder.Path, "work.bundle");

        Git(runner, "bundle", "create", bundle, "refs/heads/work", $"^{BaseSha}");

        return (bundle, Git(runner, "rev-parse", "HEAD").Trim());
    }

    // The host checkout is behind its origin: the bundle is based on a commit only the remote has.
    public (string Bundle, string Sha, string NewBase) MakeBundleBasedOnNewerRemote()
    {
        var remote = System.IO.Path.Combine(_folder.Path, "origin.git");
        var developer = System.IO.Path.Combine(_folder.Path, "developer");

        Git(_folder.Path, "clone", "--bare", "--quiet", HostRepo, remote);
        Git(HostRepo, "remote", "add", "origin", remote);
        Git(_folder.Path, "clone", "--quiet", remote, developer);
        File.WriteAllText(System.IO.Path.Combine(developer, "c.txt"), "newer");
        Commit(developer, "newer");
        Git(developer, "push", "--quiet", "origin", "main");

        var newBase = Git(developer, "rev-parse", "HEAD").Trim();

        Git(developer, "checkout", "-b", "work", "--quiet");
        File.WriteAllText(System.IO.Path.Combine(developer, "b.txt"), "two");
        Commit(developer, "work");

        var bundle = System.IO.Path.Combine(_folder.Path, "work.bundle");

        Git(developer, "bundle", "create", bundle, "refs/heads/work", $"^{newBase}");

        return (bundle, Git(developer, "rev-parse", "HEAD").Trim(), newBase);
    }

    public string HostState() => string.Join("\n---\n", Git(HostRepo, "for-each-ref"), Git(HostRepo, "status", "--porcelain"), Git(HostRepo, "worktree", "list", "--porcelain"));

    public string Git(string cwd, params string[] arguments)
    {
        var start = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, WorkingDirectory = cwd };

        foreach (var argument in new[] { "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false" }.Concat(arguments))
            start.ArgumentList.Add(argument);

        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEnd();
        var error = process.StandardError.ReadToEnd();

        process.WaitForExit();

        return process.ExitCode == 0 ? output : throw new InvalidOperationException($"git {string.Join(' ', arguments)}: {error}");
    }

    private void Commit(string repo, string message)
    {
        Git(repo, "add", "-A");
        Git(repo, "commit", "-m", message, "--quiet", "--no-verify");
    }

    // Every hook git could run in the host repo writes the marker: the tests assert it never exists.
    private void PlantHooks()
    {
        foreach (var hook in new[] { "post-checkout", "post-merge", "reference-transaction", "post-commit", "pre-commit" })
        {
            var path = System.IO.Path.Combine(HostRepo, ".git", "hooks", hook);

            File.WriteAllText(path, $"#!/bin/sh\necho {hook} >> \"{HookMarker.Replace('\\', '/')}\"\n");
        }
    }

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_folder.Path, "*", SearchOption.AllDirectories))
            File.SetAttributes(file, FileAttributes.Normal);

        _folder.Dispose();
    }
}
