using System.ComponentModel;
using System.Diagnostics;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.AppHosts;

// Runs the Aspire CLI. The AppHost it starts runs detached and may keep the output pipe open, so the CLI's exit ends a
// call: the output is read for a moment longer, never until the pipe closes.
public sealed class AspireCli(IOptions<DevHubOptions> options) : IAspireCli
{
    private const int TimedOutExitCode = -1;

    // DevHub's own settings (its token among them) and web host variables: an AppHost hands its environment to every
    // resource it starts.
    private static readonly string[] WithheldPrefixes = ["DEVHUB_", "ASPNETCORE_", "DOTNET_ENVIRONMENT"];

    private static readonly TimeSpan OutputGrace = TimeSpan.FromSeconds(2);

    public async Task<CliResult> RunAsync(IReadOnlyList<string> arguments, IReadOnlyDictionary<string, string> environment, TimeSpan timeout, CancellationToken cancellationToken)
    {
        var info = CreateStartInfo(AspireCliPath.Resolve(options.Value.AspireCli), arguments, environment);

        using var process = Start(info);

        var output = new OutputCollector(process.StandardOutput);
        var errors = new OutputCollector(process.StandardError);
        var exitCode = await WaitForExitAsync(process, timeout, cancellationToken);

        await Task.WhenAny(Task.WhenAll(output.Completion, errors.Completion), Task.Delay(OutputGrace, CancellationToken.None));

        if (exitCode == TimedOutExitCode)
            return new CliResult(exitCode, output.Text, $"{errors.Text}\naspire {arguments[0]} did not finish within {timeout.TotalSeconds:0} s.");

        return new CliResult(exitCode, output.Text, errors.Text);
    }

    public static ProcessStartInfo CreateStartInfo(string executable, IReadOnlyList<string> arguments, IReadOnlyDictionary<string, string> environment)
    {
        var info = new ProcessStartInfo(executable)
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        foreach (var argument in arguments)
            info.ArgumentList.Add(argument);

        foreach (var name in info.Environment.Keys.Where(IsWithheld).ToArray())
            info.Environment.Remove(name);

        foreach (var (name, value) in environment)
            info.Environment[name] = value;

        return info;
    }

    private static Process Start(ProcessStartInfo info)
    {
        try
        {
            return Process.Start(info) ?? throw new AspireCliException("The Aspire CLI didn't start.");
        }
        catch (Win32Exception e)
        {
            throw new AspireCliException($"The Aspire CLI didn't start ({info.FileName}, DevHub:AspireCli): {e.Message}");
        }
    }

    private static bool IsWithheld(string variable) =>
        WithheldPrefixes.Any(prefix => variable.StartsWith(prefix, StringComparison.OrdinalIgnoreCase));

    private static async Task<int> WaitForExitAsync(Process process, TimeSpan timeout, CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

        limit.CancelAfter(timeout);

        try
        {
            await process.WaitForExitAsync(limit.Token);

            return process.ExitCode;
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            cancellationToken.ThrowIfCancellationRequested();

            return TimedOutExitCode;
        }
    }
}
