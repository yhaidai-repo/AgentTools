using System.Diagnostics;
using DevHub.AppHost.Hooks;
using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using DevHub.AppHost.Tests.Support;
using Microsoft.Extensions.Logging.Abstractions;

namespace DevHub.AppHost.Tests.Hooks;

// A hook is a process on this PC: it must not outlive its timeout, run twice in one repo at once, leave its repo or
// print a secret into a log.
public sealed class HookSafetyTests
{
    private static string Manifest(string args, int timeoutSeconds = 20, bool oncePerRepo = false) =>
        $$"""
        {
          "project": "demo",
          "repos": { "shop": "./shop" },
          "hooks": { "step": { "command": "pwsh", "args": {{args}}, "timeoutSeconds": {{timeoutSeconds}}, "oncePerRepo": {{oncePerRepo.ToString().ToLowerInvariant()}}, "reads": [] } },
          "resources": {
            "one": { "type": "exe", "repo": "shop", "path": "run.exe" },
            "two": { "type": "exe", "repo": "shop", "path": "run.exe" }
          }
        }
        """;

    private static ResourceContext ContextOf(HostedManifest host, string name)
    {
        var hostContext = new HostContext(host.Builder, host.Loaded, new(new(host.Directory), "local"), ResourceConfigs.None, new(), host.Gate, "C:/tools", "C:/values");

        return new ResourceContext(hostContext, name, host.Loaded.Manifest.Resources[name]);
    }

    [Fact]
    public async Task RunAsync_StopsAHookThatRunsTooLongAndKillsItsProcess()
    {
        using var host = HostedManifest.Create(Manifest("""["-NoProfile", "-Command", "Set-Content -LiteralPath '{manifestDir}/pid.txt' -Value $PID; Start-Sleep -Seconds 60"]""", timeoutSeconds: 2), folder => folder.Write("shop/run.exe", ""));

        var context = ContextOf(host, "one");

        var exception = await Assert.ThrowsAsync<TimeoutException>(
            () => HookRunner.RunAsync(context, new HookReference { Name = "step" }, NullLogger.Instance, CancellationToken.None));

        Assert.Contains("did not finish within 2 seconds", exception.Message);
        Assert.False(await StillRunning(int.Parse(File.ReadAllText(Path.Combine(host.Directory, "pid.txt")).Trim())));
    }

    [Fact]
    public async Task RunAsync_RunsAOncePerRepoHookOnceWhileTwoResourcesRace()
    {
        const string append = """["-NoProfile", "-Command", "Set-Content -LiteralPath '{manifestDir}/ran-{resource}.txt' -Value 'x'; Start-Sleep -Milliseconds 700"]""";

        using var once = HostedManifest.Create(Manifest(append, oncePerRepo: true), folder => folder.Write("shop/run.exe", ""));

        await Task.WhenAll(
            HookRunner.RunAsync(ContextOf(once, "one"), new HookReference { Name = "step" }, NullLogger.Instance, CancellationToken.None),
            HookRunner.RunAsync(ContextOf(once, "two"), new HookReference { Name = "step" }, NullLogger.Instance, CancellationToken.None));

        Assert.Single(Directory.GetFiles(once.Directory, "ran-*.txt"));

        using var each = HostedManifest.Create(Manifest(append), folder => folder.Write("shop/run.exe", ""));

        await Task.WhenAll(
            HookRunner.RunAsync(ContextOf(each, "one"), new HookReference { Name = "step" }, NullLogger.Instance, CancellationToken.None),
            HookRunner.RunAsync(ContextOf(each, "two"), new HookReference { Name = "step" }, NullLogger.Instance, CancellationToken.None));

        Assert.Equal(2, Directory.GetFiles(each.Directory, "ran-*.txt").Length);
    }

    [Fact]
    public async Task RunAsync_LogsAnAnnouncedVariableByNameOnly()
    {
        using var host = HostedManifest.Create(Manifest("""["-NoProfile", "-Command", "Write-Output 'devhub-env: API_KEY=s3cret-value'; Write-Output 'plain line'"]"""), folder => folder.Write("shop/run.exe", ""));

        var context = ContextOf(host, "one");
        var log = new ListLogger();

        await HookRunner.RunAsync(context, new HookReference { Name = "step" }, log, CancellationToken.None);

        Assert.Equal("s3cret-value", context.Host.HookEnvironment.For("one")["API_KEY"]);
        Assert.DoesNotContain(log.Lines, line => line.Contains("s3cret-value"));
        Assert.Contains(log.Lines, line => line.Contains("API_KEY"));
        Assert.Contains("plain line", log.Lines);
    }

    [Fact]
    public void For_AcceptsAPathInsideTheRepoAndRefusesOneThatLeavesIt()
    {
        using var host = HostedManifest.Create(Manifest("[]"));

        var context = ContextOf(host, "one");

        var inside = HookTokens.For(context, new HookReference { Name = "step", Path = "src/Api" });

        Assert.Equal(Path.GetFullPath(Path.Combine(host.Directory, "shop", "src", "Api")), inside["path"]);

        var exception = Assert.Throws<InvalidOperationException>(() => HookTokens.For(context, new HookReference { Name = "step", Path = "../outside" }));

        Assert.Contains("outside its repo", exception.Message);
        Assert.Throws<InvalidOperationException>(() => HookTokens.For(context, new HookReference { Name = "step", Path = "../shop-other/x" }));
    }

    private static async Task<bool> StillRunning(int pid)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            if (!ProcessExists(pid))
            {
                return false;
            }

            await Task.Delay(250);
        }

        return true;
    }

    private static bool ProcessExists(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);

            return !process.HasExited;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }
}
