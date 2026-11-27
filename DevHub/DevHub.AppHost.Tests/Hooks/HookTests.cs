using DevHub.AppHost.Hooks;
using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using DevHub.AppHost.Tests.Support;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Tests.Hooks;

public sealed class HookTests
{
    private static string Manifest(string hookCommand, string hookArgs) =>
        $$"""
        {
          "project": "demo",
          "hooks": { "step": { "command": "{{hookCommand}}", "args": {{hookArgs}}, "timeoutSeconds": 20, "reads": [] } },
          "resources": {
            "tool": { "type": "exe", "path": "tool.exe", "hooks": { "beforeStart": [ { "name": "step", "path": "src/Api" } ] } }
          }
        }
        """;

    private static ResourceContext ContextOf(HostedManifest host)
    {
        var hostContext = new HostContext(host.Builder, host.Loaded, new(new(host.Directory), "local"), ResourceConfigs.None, new HookEnvironment(), new HookGate(), "C:/tools", "C:/values");

        return new ResourceContext(hostContext, "tool", host.Loaded.Manifest.Resources["tool"]);
    }

    [Fact]
    public void Expand_ReplacesEveryToken()
    {
        var tokens = new Dictionary<string, string> { ["repoDir"] = "C:/repo", ["resource"] = "api" };

        Assert.Equal("C:/repo/api and api", HookTokens.Expand("{repoDir}/{resource} and {resource}", tokens));
    }

    [Fact]
    public void For_ResolvesThePathOfTheReferenceAgainstTheRepoFolder()
    {
        using var host = HostedManifest.Create(Manifest("pwsh", "[]"));

        var context = ContextOf(host);
        var tokens = HookTokens.For(context, new HookReference { Name = "step", Path = "src/Api" });

        Assert.Equal(Path.GetFullPath(Path.Combine(host.Directory, "src/Api")), tokens["path"]);
        Assert.Equal("C:/tools", tokens["toolDir"]);
        Assert.Equal("local", tokens["environment"]);
    }

    [Fact]
    public async Task RunAsync_PassesTheContextAsEnvironmentAndSucceeds()
    {
        using var host = HostedManifest.Create(Manifest("pwsh", """["-NoProfile", "-Command", "if ($env:DEVHUB_RESOURCE -eq 'tool' -and '{resource}' -eq 'tool') { exit 0 } else { exit 3 }"]"""));

        var context = ContextOf(host);

        await HookRunner.RunAsync(context, new HookReference { Name = "step" }, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance, CancellationToken.None);
    }

    [Fact]
    public async Task RunAsync_RefusesAHookThatFails()
    {
        using var host = HostedManifest.Create(Manifest("pwsh", """["-NoProfile", "-Command", "exit 7"]"""));

        var context = ContextOf(host);

        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => HookRunner.RunAsync(context, new HookReference { Name = "step" }, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance, CancellationToken.None));

        Assert.Contains("exited with code 7", exception.Message);
    }

    [Fact]
    public async Task RunAsync_CollectsTheEnvironmentAHookAnnounces()
    {
        using var host = HostedManifest.Create(Manifest("pwsh", """["-NoProfile", "-Command", "Write-Output 'devhub-env: CONTENT_ROOT=C:/out/dir'; Write-Output 'noise'"]"""));

        var context = ContextOf(host);

        await HookRunner.RunAsync(context, new HookReference { Name = "step" }, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance, CancellationToken.None);

        Assert.Equal("C:/out/dir", context.Host.HookEnvironment.For("tool")["CONTENT_ROOT"]);
        Assert.Single(context.Host.HookEnvironment.For("tool"));
    }

    [Fact]
    public async Task RunAsync_SendsTheOutputOfAHookToTheLog()
    {
        using var host = HostedManifest.Create(Manifest("pwsh", """["-NoProfile", "-Command", "Write-Output 'hello from the hook'"]"""));

        var context = ContextOf(host);
        var log = new ListLogger();

        await HookRunner.RunAsync(context, new HookReference { Name = "step" }, log, CancellationToken.None);

        Assert.Contains("hello from the hook", log.Lines);
    }
}
