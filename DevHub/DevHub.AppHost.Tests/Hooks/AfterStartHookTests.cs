using System.Runtime.CompilerServices;
using DevHub.AppHost.Hooks;
using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Hooks;

public sealed class AfterStartHookTests
{
    private static string Manifest(string hookArgs) =>
        $$"""
        {
          "project": "demo",
          "hooks": { "check": { "command": "pwsh", "args": {{hookArgs}}, "timeoutSeconds": 20, "reads": [] } },
          "resources": {
            "tool": { "type": "exe", "path": "tool.exe", "hooks": { "afterStart": ["check"] } }
          }
        }
        """;

    private static ResourceContext ContextOf(HostedManifest host)
    {
        var hostContext = new HostContext(host.Builder, host.Loaded, new(new(host.Directory), "local"), ResourceConfigs.None, new HookEnvironment(), new HookGate(), "C:/tools", "C:/values");

        return new ResourceContext(hostContext, "tool", host.Loaded.Manifest.Resources["tool"]);
    }

    private static async IAsyncEnumerable<IReadOnlyList<LogLine>> ConsoleOf(string[] lines, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        yield return lines.Select((line, index) => new LogLine(index + 1, line, false)).ToList();

        await Task.Delay(Timeout.Infinite, cancellationToken);
    }

    private static async Task<int> RunAsync(HostedManifest host, string[] console, ListLogger log)
    {
        var stops = 0;
        var context = ContextOf(host);

        await AfterStartHooks.RunAsync(
            context,
            context.Resource.Hooks.AfterStart,
            log,
            ConsoleOf(console),
            Path.Combine(host.Directory, "console-tool.log"),
            () =>
            {
                stops++;

                return Task.CompletedTask;
            },
            CancellationToken.None);

        return stops;
    }

    [Fact]
    public async Task A_failing_hook_stops_the_resource_and_says_why()
    {
        using var host = HostedManifest.Create(Manifest("""["-NoProfile", "-Command", "Write-Output 'unrequested worker'; exit 3"]"""));

        var log = new ListLogger();

        var stops = await RunAsync(host, [], log);

        Assert.Equal(1, stops);
        Assert.Contains(log.Lines, line => line.Contains("exited with code 3") && line.Contains("so it is stopped"));
    }

    [Fact]
    public async Task A_hook_that_runs_out_of_time_stops_the_resource()
    {
        using var host = HostedManifest.Create(Manifest("""["-NoProfile", "-Command", "Start-Sleep -Seconds 60"]""").Replace("\"timeoutSeconds\": 20", "\"timeoutSeconds\": 1"));

        var stops = await RunAsync(host, [], new ListLogger());

        Assert.Equal(1, stops);
    }

    [Fact]
    public async Task A_passing_hook_leaves_the_resource_running_and_reads_its_console_in_the_file_it_is_given()
    {
        const string Script = "$deadline = (Get-Date).AddSeconds(15); do { $text = Get-Content -Raw -ErrorAction SilentlyContinue $env:DEVHUB_RESOURCE_LOG; Start-Sleep -Milliseconds 50 } while ($text -notmatch 'Content root path' -and (Get-Date) -lt $deadline); if ($text -match 'Content root path') { exit 0 } else { exit 4 }";

        using var host = HostedManifest.Create(Manifest($$"""["-NoProfile", "-Command", "{{Script}}"]"""));

        var stops = await RunAsync(host, ["Hosting environment: Development", "Content root path: D:/out"], new ListLogger());

        Assert.Equal(0, stops);
        Assert.Contains("Content root path: D:/out", File.ReadAllText(Path.Combine(host.Directory, "console-tool.log")));
    }
}
