using System.Diagnostics;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests;

public sealed class ScriptRunnerTests : IDisposable
{
    private readonly TempFolder _scripts = new();

    [Fact]
    public async Task A_script_that_runs_past_the_timeout_is_killed_and_reported()
    {
        var pidFile = Path.Combine(_scripts.Path, "pid.txt");
        var runner = CreateRunner(timeoutSeconds: 2);

        WriteSleepingScript(pidFile);

        var output = await runner.RunScriptAsync("sleep.ps1", [], CancellationToken.None);

        Assert.Equal(-1, output.ExitCode);
        Assert.Equal("timed out after 2 s", output.Lines[^1]);
        Assert.True(await HasExitedAsync(int.Parse(File.ReadAllText(pidFile).Trim())));
    }

    [Fact]
    public async Task A_cancel_of_the_caller_kills_the_script_and_is_rethrown()
    {
        var pidFile = Path.Combine(_scripts.Path, "pid.txt");
        var runner = CreateRunner(timeoutSeconds: 60);
        using var cancellation = new CancellationTokenSource(TimeSpan.FromSeconds(3));

        WriteSleepingScript(pidFile);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => runner.RunScriptAsync("sleep.ps1", [], cancellation.Token));

        Assert.True(await HasExitedAsync(int.Parse(File.ReadAllText(pidFile).Trim())));
    }

    [Fact]
    public async Task A_script_that_finishes_in_time_returns_its_exit_code_and_lines()
    {
        var runner = CreateRunner(timeoutSeconds: 60);

        _scripts.Write("quick.ps1", "Write-Output 'done'; exit 3");

        var output = await runner.RunScriptAsync("quick.ps1", [], CancellationToken.None);

        Assert.Equal(3, output.ExitCode);
        Assert.Equal(["done"], output.Lines);
    }

    private ScriptRunner CreateRunner(int timeoutSeconds) =>
        new(Options.Create(new DevHubOptions { ScriptsDir = _scripts.Path, ScriptTimeoutSeconds = timeoutSeconds }));

    private void WriteSleepingScript(string pidFile) =>
        _scripts.Write("sleep.ps1", $"Set-Content -LiteralPath '{pidFile}' -Value $PID; Start-Sleep -Seconds 120");

    private static async Task<bool> HasExitedAsync(int processId)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            if (!IsRunning(processId))
            {
                return true;
            }

            await Task.Delay(250);
        }

        return false;
    }

    private static bool IsRunning(int processId)
    {
        try
        {
            using var process = Process.GetProcessById(processId);

            return !process.HasExited;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    public void Dispose() => _scripts.Dispose();
}
