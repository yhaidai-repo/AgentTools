using System.Diagnostics;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Sources;

// git for imported sources: never with hooks, a file-system monitor or a credential helper, never asking for input.
public sealed class SourceGit(StackFolders folders)
{
    public TimeSpan Timeout { get; init; } = TimeSpan.FromMinutes(5);

    public async Task<GitRun> RunAsync(string workingDir, IEnumerable<string> arguments, CancellationToken cancellation)
    {
        Directory.CreateDirectory(folders.NoHooksDir);

        using var process = Process.Start(StartInfo(workingDir, arguments)) ?? throw new InvalidOperationException("git didn't start.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);

        timeout.CancelAfter(Timeout);

        try
        {
            return await ReadRunAsync(process, timeout.Token);
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            return new GitRun(-1, $"git timed out after {Timeout.TotalSeconds:0} s: {process.StartInfo.ArgumentList.LastOrDefault()}");
        }
        finally
        {
            KillWhenRunning(process);
        }
    }

    private static async Task<GitRun> ReadRunAsync(Process process, CancellationToken cancellation)
    {
        var output = process.StandardOutput.ReadToEndAsync(cancellation);
        var error = process.StandardError.ReadToEndAsync(cancellation);

        await process.WaitForExitAsync(cancellation);

        return new GitRun(process.ExitCode, $"{await output}{await error}".Trim());
    }

    // git's helpers (upload-pack, index-pack) are children: a timeout or a cancelled request must not leave them running.
    private static void KillWhenRunning(Process process)
    {
        if (!process.HasExited)
            process.Kill(entireProcessTree: true);
    }

    private ProcessStartInfo StartInfo(string workingDir, IEnumerable<string> arguments)
    {
        var start = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = workingDir };

        foreach (var setting in new[] { $"core.hooksPath={folders.NoHooksDir}", "core.fsmonitor=false", "credential.helper=", "protocol.ext.allow=never", "core.symlinks=false" })
        {
            start.ArgumentList.Add("-c");
            start.ArgumentList.Add(setting);
        }

        foreach (var argument in arguments)
            start.ArgumentList.Add(argument);

        start.Environment["GIT_TERMINAL_PROMPT"] = "0";

        return start;
    }
}
