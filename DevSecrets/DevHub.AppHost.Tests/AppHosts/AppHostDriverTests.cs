using System.Text.Json.Nodes;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.AppHosts;

namespace DevHub.AppHost.Tests.AppHosts;

// The driver's CLI calls, the per-project AppHost folder and the process it starts.
public sealed class AppHostDriverTests : IDisposable
{
    private readonly StackHarness _harness = new();

    private AppHostDriver Driver => _harness.Get<AppHostDriver>();

    [Fact]
    public async Task A_start_prepares_the_projects_own_copy_of_the_AppHost()
    {
        await Driver.StartAsync("shop", await EnvironmentAsync(), CancellationToken.None);

        var folder = _harness.Get<AppHostFolder>().RootOf("shop");

        Assert.Equal(Path.Combine(_harness.Options.AppHostsDir, "shop"), folder);

        foreach (var file in new[] { "DevHub.AppHost.csproj", "AppHost.cs", "aspire.config.json", "Directory.Build.props", "Directory.Packages.props", "nuget.config" })
            Assert.True(File.Exists(Path.Combine(folder, file)), file);

        Assert.True(File.Exists(Path.Combine(folder, "Hosting", "ManifestHost.cs")));
        Assert.False(Directory.Exists(Path.Combine(folder, "bin")));
    }

    [Fact]
    public void A_source_removed_since_the_last_start_leaves_the_copy_and_the_build_output_stays()
    {
        var appHost = _harness.Get<AppHostFolder>();
        var folder = Path.GetDirectoryName(appHost.Prepare("shop"))!;
        var gone = Path.Combine(folder, "Hosting", "Gone.cs");
        var built = Path.Combine(folder, "obj", "kept.cs");

        File.WriteAllText(gone, "old");
        Directory.CreateDirectory(Path.GetDirectoryName(built)!);
        File.WriteAllText(built, "output");
        appHost.Prepare("shop");

        Assert.False(File.Exists(gone));
        Assert.True(File.Exists(built));
    }

    [Fact]
    public void Each_project_gets_its_own_dashboard_ports_on_the_loopback_address()
    {
        var shop = Urls("shop");
        var other = Urls("other");

        Assert.All(shop.Concat(other), url => Assert.StartsWith("http://127.0.0.1:", url));
        Assert.Equal(3, shop.Distinct().Count());
        Assert.Empty(shop.Intersect(other));
    }

    [Fact]
    public async Task Resource_commands_name_the_resource_the_command_and_the_projects_AppHost()
    {
        await Driver.StartAsync("shop", await EnvironmentAsync(), CancellationToken.None);
        await Driver.CommandAsync("shop", "api", "switch-orders", CancellationToken.None, "--value", "dev");
        await Driver.StopAsync("shop", CancellationToken.None);

        Assert.Equal(["start [shop]", "resource api switch-orders --value dev [shop]", "stop [shop]"], _harness.Cli.Commands);
        Assert.False(await Driver.IsRunningAsync("shop", CancellationToken.None));
    }

    [Fact]
    public void DevHubs_token_and_web_settings_are_not_handed_to_the_AppHost()
    {
        Environment.SetEnvironmentVariable("DevHub__Token", "the-token");
        Environment.SetEnvironmentVariable("ASPNETCORE_URLS", "http://127.0.0.1:47811");

        try
        {
            var info = AspireCli.CreateStartInfo("aspire", ["start"], new Dictionary<string, string> { ["DEVHUB_MANIFEST"] = "m.json" });

            Assert.DoesNotContain("DevHub__Token", info.Environment.Keys, StringComparer.OrdinalIgnoreCase);
            Assert.DoesNotContain("ASPNETCORE_URLS", info.Environment.Keys, StringComparer.OrdinalIgnoreCase);
            Assert.Equal("m.json", info.Environment["DEVHUB_MANIFEST"]);
            Assert.Equal(["start"], info.ArgumentList);
        }
        finally
        {
            Environment.SetEnvironmentVariable("DevHub__Token", null);
            Environment.SetEnvironmentVariable("ASPNETCORE_URLS", null);
        }
    }

    [Fact]
    public async Task A_CLI_call_answers_its_exit_code_and_output()
    {
        var options = Microsoft.Extensions.Options.Options.Create(new DevSecrets.DevHub.Models.DevHubOptions { AspireCli = "git" });
        var cli = new AspireCli(options);

        var ok = await cli.RunAsync(["--version"], new Dictionary<string, string>(), TimeSpan.FromMinutes(1), CancellationToken.None);
        var failed = await cli.RunAsync(["no-such-command"], new Dictionary<string, string>(), TimeSpan.FromMinutes(1), CancellationToken.None);

        Assert.True(ok.Succeeded);
        Assert.Contains("git version", ok.Output);
        Assert.False(failed.Succeeded);
        Assert.Contains("no-such-command", failed.Errors);
    }

    [Fact]
    public async Task A_CLI_call_that_does_not_end_is_ended()
    {
        var options = Microsoft.Extensions.Options.Options.Create(new DevSecrets.DevHub.Models.DevHubOptions { AspireCli = "pwsh" });
        var cli = new AspireCli(options);

        var result = await cli.RunAsync(["-NoProfile", "-Command", "Start-Sleep 60"], new Dictionary<string, string>(), TimeSpan.FromSeconds(3), CancellationToken.None);

        Assert.False(result.Succeeded);
        Assert.Contains("did not finish within 3 s", result.Errors);
    }

    [Fact]
    public void A_bare_CLI_name_resolves_to_the_file_a_process_start_can_run()
    {
        var resolved = AspireCliPath.Resolve("git");

        Assert.True(File.Exists(resolved), resolved);
        Assert.Equal("D:/tools/aspire.cmd", AspireCliPath.Resolve("D:/tools/aspire.cmd"));
        Assert.Equal("no-such-tool-anywhere", AspireCliPath.Resolve("no-such-tool-anywhere"));
    }

    // A copy of cmd.exe stands in for an AppHost's program; it and the process it started are ended.
    [Fact]
    public void The_processes_running_from_a_folder_are_ended_and_no_others()
    {
        using var folder = new TempFolder();
        var program = Path.Combine(folder.Path, "bin", "stand-in.exe");

        Directory.CreateDirectory(Path.GetDirectoryName(program)!);
        File.Copy(Path.Combine(Environment.SystemDirectory, "cmd.exe"), program);

        using var running = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(program, ["/c", "ping -n 60 127.0.0.1 >nul"]) { CreateNoWindow = true })!;
        var sweeper = new AppHostProcesses(Microsoft.Extensions.Logging.Abstractions.NullLogger<AppHostProcesses>.Instance);

        var elsewhere = sweeper.EndUnder(folder.Path + "-other");
        var sweep = sweeper.EndUnder(folder.Path);

        Assert.Equal(new DevSecrets.DevHub.Models.ProcessSweep(0, 0), elsewhere);
        Assert.Equal(new DevSecrets.DevHub.Models.ProcessSweep(1, 0), sweep);
        Assert.True(running.WaitForExit(TimeSpan.FromSeconds(10)));
    }

    private string[] Urls(string project)
    {
        var projectFile = _harness.Get<AppHostFolder>().Prepare(project);
        var settings = JsonNode.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(projectFile)!, "Properties", "launchSettings.json")))!;
        var profile = settings["profiles"]!["http"]!;
        var variables = profile["environmentVariables"]!;

        return
        [
            profile["applicationUrl"]!.ToString(),
            variables["ASPIRE_DASHBOARD_OTLP_ENDPOINT_URL"]!.ToString(),
            variables["ASPIRE_RESOURCE_SERVICE_ENDPOINT_URL"]!.ToString()
        ];
    }

    private Task<Dictionary<string, string>> EnvironmentAsync() =>
        Task.FromResult(new Dictionary<string, string> { ["DEVHUB_MANIFEST"] = Path.Combine(_harness.Options.ProjectDir, "manifest.json") });

    public void Dispose() => _harness.Dispose();
}
