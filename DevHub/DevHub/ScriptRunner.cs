using System.Diagnostics;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub;

// Runs the tool's PowerShell scripts: the store check and the steps shared with the AppHost's hooks.
public sealed class ScriptRunner(IOptions<DevHubOptions> options)
{
    private const int TimedOutExitCode = -1;

    public Process StartScript(string script, IEnumerable<string> arguments, Action<string> onLine, IReadOnlyDictionary<string, string>? environment = null)
    {
        var process = new Process { StartInfo = CreateStartInfo(script, arguments, environment ?? new Dictionary<string, string>()) };

        process.OutputDataReceived += (_, e) => ForwardLine(e.Data, onLine);
        process.ErrorDataReceived += (_, e) => ForwardLine(e.Data, onLine);
        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();

        return process;
    }

    public async Task<ScriptOutput> RunScriptAsync(string script, IEnumerable<string> arguments, CancellationToken cancellationToken, IReadOnlyDictionary<string, string>? environment = null)
    {
        var lines = new List<string>();
        var gate = new Lock();
        using var process = StartScript(script, arguments, line => AddLine(lines, gate, line), environment);
        var exitCode = await WaitForExitAsync(process, cancellationToken);

        return exitCode is { } code
            ? new ScriptOutput(code, lines)
            : new ScriptOutput(TimedOutExitCode, [.. lines, $"timed out after {options.Value.ScriptTimeoutSeconds} s"]);
    }

    // Null when the script ran past the timeout and its process tree was killed. The caller's cancel is rethrown.
    private async Task<int?> WaitForExitAsync(Process process, CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

        limit.CancelAfter(TimeSpan.FromSeconds(options.Value.ScriptTimeoutSeconds));

        try
        {
            // Also waits until both output streams are read to the end.
            await process.WaitForExitAsync(limit.Token);

            return process.ExitCode;
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            cancellationToken.ThrowIfCancellationRequested();

            return null;
        }
    }

    private ProcessStartInfo CreateStartInfo(string script, IEnumerable<string> arguments, IReadOnlyDictionary<string, string> environment)
    {
        var startInfo = new ProcessStartInfo("pwsh")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = options.Value.ScriptsDir
        };

        startInfo.ArgumentList.Add("-NoProfile");
        startInfo.ArgumentList.Add("-NonInteractive");
        startInfo.ArgumentList.Add("-File");
        startInfo.ArgumentList.Add(Path.Combine(options.Value.ScriptsDir, script));

        foreach (var argument in arguments)
            startInfo.ArgumentList.Add(argument);

        // Plain text: agents read this output.
        startInfo.Environment["NO_COLOR"] = "1";

        foreach (var variable in environment)
            startInfo.Environment[variable.Key] = variable.Value;

        return startInfo;
    }

    private static void ForwardLine(string? line, Action<string> onLine)
    {
        if (line is not null)
            onLine(line);
    }

    private static void AddLine(List<string> lines, Lock gate, string line)
    {
        lock (gate)
        {
            lines.Add(line);
        }
    }
}
