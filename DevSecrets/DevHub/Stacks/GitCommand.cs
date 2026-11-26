using System.Diagnostics;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// git in a person's checkout, with their settings (imported sources use SourceGit, which withholds them).
internal static class GitCommand
{
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(5);

    public static async Task<GitRun> RunAsync(string folder, IEnumerable<string> arguments, CancellationToken cancellationToken)
    {
        using var process = Process.Start(StartInfo(folder, arguments)) ?? throw new InvalidOperationException("git didn't start.");
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

        limit.CancelAfter(Timeout);

        try
        {
            var output = process.StandardOutput.ReadToEndAsync(limit.Token);
            var errors = process.StandardError.ReadToEndAsync(limit.Token);

            await process.WaitForExitAsync(limit.Token);

            // Only a failed run's errors belong to the answer: callers parse a successful run's output.
            return new GitRun(process.ExitCode, process.ExitCode == 0 ? (await output).Trim() : $"{await output}{await errors}".Trim());
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            cancellationToken.ThrowIfCancellationRequested();

            return new GitRun(-1, $"git timed out after {Timeout.TotalSeconds:0} s.");
        }
    }

    private static ProcessStartInfo StartInfo(string folder, IEnumerable<string> arguments)
    {
        var start = new ProcessStartInfo("git") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };

        foreach (var argument in arguments.Prepend(folder).Prepend("-C"))
            start.ArgumentList.Add(argument);

        // No one is there to answer a credential prompt.
        start.Environment["GIT_TERMINAL_PROMPT"] = "0";

        return start;
    }
}
