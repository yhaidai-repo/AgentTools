using DevHub.AppHost.Tests.Sources;
using DevSecrets.DevHub;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Secrets;
using DevSecrets.DevHub.Sources;
using DevSecrets.DevHub.Stacks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests.Support;

// DevHub's stack services over two temporary projects ("shop", the default, and "other"), or over a new store with none,
// a real git checkout, the fake Aspire CLI and the repository's own scripts. Nothing is started.
internal sealed class StackHarness : IDisposable
{
    public const string Secret = "s3cret-value-1234";
    public const string Owner = "powerloom-run-7";

    private const string ShopManifest = """
        {
          "project": "shop",
          "defaultEnvironment": "dev",
          "resources": {
            "broker": { "type": "container", "path": "broker:4", "port": 5673, "health": { "tcp": 5673 } },
            "api": { "type": "dotnet", "repo": "shop", "path": "api/Api.csproj", "port": 6101, "health": { "url": "/health" }, "dependsOn": ["broker"] },
            "worker": { "type": "dotnet", "repo": "shop", "path": "worker/Worker.csproj", "configurable": ["workers"] },
            "tool": { "type": "dotnet", "repo": "tools", "path": "tool/Tool.csproj", "port": 6102 },
            "settings": { "type": "dotnet", "repo": "shop" }
          }
        }
        """;

    private const string OtherManifest = """
        { "project": "other", "resources": { "site": { "type": "node", "path": "site", "port": 7101 } } }
        """;

    private readonly ServiceProvider _services;

    public StackHarness(bool hasProjects = true)
    {
        Environment.SetEnvironmentVariable("LOCAL_STACK_DIR", null);

        var valuesDir = Path.Combine(Git.Root, "values");
        var projectDir = hasProjects ? WriteProjects(valuesDir) : "";

        Write(Path.Combine(valuesDir, "values.dev.json"), $"{{ \"api-key\": \"{Secret}\" }}");
        Write(Path.Combine(valuesDir, "values.local.json"), "{ \"$extends\": \"dev\", \"api-url\": \"https://localhost:6101\" }");
        Options = new DevHubOptions
        {
            Token = new string('k', 40),
            ScriptsDir = ToolFolder.Path,
            ProjectDir = projectDir,
            ValuesDir = valuesDir,
            AppHostsDir = Path.Combine(Git.Root, "apphosts"),
            StartTimeoutSeconds = 2,
            AppHostGraceSeconds = 1,
            PollMilliseconds = 1,
            PortReleaseSeconds = 0
        };
        _services = Build(Options);
    }

    public GitFixture Git { get; } = new();

    public GitFixture Tools { get; } = new();

    public FakeAspireCli Cli { get; } = new();

    public FakePortProbe Ports { get; } = new();

    public FakeAppHostProcesses Processes { get; } = new();

    public ShiftedTime Time { get; } = new();

    public DevHubOptions Options { get; }

    public StackService Stacks => Get<StackService>();

    public ServiceOperations Operations => Get<ServiceOperations>();

    public ProjectStack Shop => Stack("shop");

    public T Get<T>()
        where T : notnull => _services.GetRequiredService<T>();

    public ProjectStack Stack(string project) => Get<StackRegistry>().Find(project).Value!;

    // A second DevHub over the same folders and AppHosts, as after a restart.
    public ServiceProvider Restarted() => Build(Options);

    public static StartStackRequest Request(params string[] services) => new(services, null, null, Owner);

    // Starts and waits until the background run has ended.
    public async Task<StackStatus> StartAsync(StartStackRequest request)
    {
        var result = await Stacks.StartAsync(request, CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error);

        return await SettledAsync(request.Project);
    }

    public async Task<StackStatus> SettledAsync(string? project = null)
    {
        await Stack(project ?? "shop").Work;

        return await StatusAsync(project);
    }

    public async Task<StackStatus> StatusAsync(string? project = null) => (await Stacks.GetStatusAsync(project, CancellationToken.None)).Value!;

    private string WriteProjects(string valuesDir)
    {
        var projectDir = Path.Combine(valuesDir, "projects", "shop");

        Write(Path.Combine(projectDir, "manifest.json"), ShopManifest);
        Write(Path.Combine(projectDir, "map.json"), $"{{ \"repos\": {{ \"shop\": \"{Slashed(Git.HostRepo)}\", \"tools\": \"{Slashed(Tools.HostRepo)}\" }} }}");
        Write(Path.Combine(valuesDir, "projects", "other", "manifest.json"), OtherManifest);

        return projectDir;
    }

    private ServiceProvider Build(DevHubOptions options)
    {
        var services = new ServiceCollection();

        services.AddLogging();
        services.AddSingleton<IOptions<DevHubOptions>>(Microsoft.Extensions.Options.Options.Create(options));
        services.AddSingleton<TimeProvider>(Time);
        services.AddSingleton<ScriptRunner>();
        services.AddSingleton<DevSecretsFiles>();
        services.AddSingleton<SourceGit>();
        services.AddSingleton<SourceImporter>();
        services.AddSingleton<DevSecretValues>();
        services.AddStacks();
        services.AddSingleton<IAppHostProcesses>(Processes);
        services.AddSingleton<IAspireCli>(Cli);
        services.AddSingleton<IPortProbe>(Ports);
        services.AddSingleton<StackExpiryService>();

        return services.BuildServiceProvider();
    }

    private static string Slashed(string path) => path.Replace('\\', '/');

    private static void Write(string path, string content)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }

    public void Dispose()
    {
        _services.Dispose();
        Git.Dispose();
        Tools.Dispose();
    }
}
