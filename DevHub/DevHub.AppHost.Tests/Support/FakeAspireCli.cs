using System.Text.Json;
using System.Text.Json.Nodes;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevHub.AppHost.Tests.Support;

// The Aspire CLI over an AppHost that exists only here: resources of the manifest it was started with, each with a
// state that the resource commands move. Records every call.
internal sealed class FakeAspireCli : IAspireCli
{
    public const string DashboardToken = "t0k3n-0f-the-dashboard";

    private readonly Lock _gate = new();

    // Per AppHost project file: resource name to state.
    private readonly Dictionary<string, Dictionary<string, string>> _appHosts = [];
    private readonly Dictionary<string, Dictionary<string, string>> _targets = [];
    private readonly List<string> _calls = [];

    // Resources that fail instead of running.
    public HashSet<string> Failing { get; } = [];

    // Resources whose next describes answer "Starting" this many times.
    public Dictionary<string, int> Unsettled { get; } = [];

    public bool StartFails { get; set; }

    // The start fails (as a timed-out call does) and its AppHost shows up this many "ps" calls later.
    public int? AppearsAfter { get; set; }

    public bool PsFails { get; set; }

    // What a resource's log holds, instead of the default two lines.
    public Dictionary<string, string> Logged { get; } = [];

    private (string AppHost, int Polls)? _late;

    public List<IReadOnlyDictionary<string, string>> StartEnvironments { get; } = [];

    // Runs as a resource is started: what its hooks would have left behind.
    public Action<string>? OnResourceStarted { get; set; }

    public IReadOnlyList<string> Calls
    {
        get
        {
            lock (_gate)
            {
                return _calls.ToArray();
            }
        }
    }

    public int RunningAppHosts
    {
        get
        {
            lock (_gate)
            {
                return _appHosts.Count;
            }
        }
    }

    // The calls that change something, without the queries.
    public IReadOnlyList<string> Commands => Calls.Where(call => !call.StartsWith("ps", StringComparison.Ordinal) && !call.StartsWith("describe", StringComparison.Ordinal) && !call.StartsWith("logs", StringComparison.Ordinal)).ToArray();

    public void ClearCalls()
    {
        lock (_gate)
        {
            _calls.Clear();
        }
    }

    // The AppHost dies without a stop.
    public void Crash()
    {
        lock (_gate)
        {
            _appHosts.Clear();
        }
    }

    public Task<CliResult> RunAsync(IReadOnlyList<string> arguments, IReadOnlyDictionary<string, string> environment, TimeSpan timeout, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        lock (_gate)
        {
            return Task.FromResult(Run(arguments, environment));
        }
    }

    private CliResult Run(IReadOnlyList<string> arguments, IReadOnlyDictionary<string, string> environment)
    {
        var appHost = ValueAfter(arguments, "--apphost");
        var project = appHost is null ? "" : Path.GetFileName(Path.GetDirectoryName(appHost))!;
        var words = arguments.TakeWhile(argument => argument is not ("--apphost" or "--non-interactive" or "--format" or "--tail")).ToArray();

        _calls.Add($"{string.Join(' ', words)} [{project}]".Replace(" []", ""));

        return arguments[0] switch
        {
            "ps" => Ps(),
            "start" => Start(appHost!, environment),
            "stop" => Stop(appHost!),
            "describe" => Describe(appHost!),
            "resource" => Command(appHost!, arguments),
            _ => Ok(JsonSerializer.Serialize(new { logs = new[] { new { content = Logged.GetValueOrDefault(arguments[1], $"{arguments[1]} out"), isError = false }, new { content = $"{arguments[1]} err", isError = true } } })),
        };
    }

    private static string DashboardUrl => $"http://localhost:1234/login?t={DashboardToken}";

    private static CliResult Ok(string output = "") => new(0, output, "");

    private static CliResult Failed(string error) => new(1, "", error);

    private static string? ValueAfter(IReadOnlyList<string> arguments, string name)
    {
        var index = arguments.ToList().IndexOf(name);

        return index < 0 ? null : arguments[index + 1];
    }

    private CliResult Ps()
    {
        if (PsFails)
            return Failed($"The CLI is broken. {DashboardUrl}");

        ShowLateAppHost();

        return Ok(new JsonArray(_appHosts.Keys.Select(path => (JsonNode)new JsonObject { ["appHostPath"] = path, ["dashboardUrl"] = DashboardUrl }).ToArray()).ToJsonString());
    }

    private void ShowLateAppHost()
    {
        if (_late is not { } late)
            return;

        if (late.Polls > 0)
        {
            _late = (late.AppHost, late.Polls - 1);

            return;
        }

        _appHosts[late.AppHost] = [];
        _late = null;
    }

    private CliResult Start(string appHost, IReadOnlyDictionary<string, string> environment)
    {
        StartEnvironments.Add(environment);

        if (AppearsAfter is { } polls)
        {
            _late = (appHost, polls);

            return new CliResult(-1, "", "aspire start did not finish in time.");
        }

        if (StartFails)
            return Failed($"Build failed. Dashboard: {DashboardUrl}");

        var manifest = JsonNode.Parse(File.ReadAllText(environment["DEVHUB_MANIFEST"]))!;

        _appHosts[appHost] = manifest["resources"]!.AsObject().ToDictionary(resource => resource.Key, _ => "NotStarted");
        _targets.Clear();

        return Ok($"{{ \"dashboardUrl\": \"{DashboardUrl}\" }}");
    }

    private CliResult Stop(string appHost) => _appHosts.Remove(appHost) ? Ok() : Failed("No running AppHost.");

    private CliResult Describe(string appHost)
    {
        if (!_appHosts.TryGetValue(appHost, out var resources))
            return Failed("No running AppHost.");

        var described = resources.Select(resource => (JsonNode)Described(resource.Key, resource.Value)).ToList();

        described.Add(new JsonObject { ["displayName"] = "value-dev-api-key", ["resourceType"] = "Parameter", ["state"] = "Running" });

        return Ok($"Banner line\n{new JsonObject { ["resources"] = new JsonArray([.. described]) }.ToJsonString()}");
    }

    private JsonObject Described(string name, string state)
    {
        var pending = Unsettled.GetValueOrDefault(name);

        if (pending > 0)
            Unsettled[name] = pending - 1;

        var shown = pending > 0 ? "Starting" : state;
        var properties = new JsonObject();

        foreach (var (dependency, target) in _targets.GetValueOrDefault(name) ?? [])
            properties[$"target.{dependency}"] = target;

        return new JsonObject
        {
            ["displayName"] = name,
            ["resourceType"] = "Project",
            ["state"] = shown,
            ["healthStatus"] = shown == "Running" ? "Healthy" : null,
            ["properties"] = properties,
            ["urls"] = new JsonArray(new JsonObject { ["url"] = $"http://localhost/{name}" })
        };
    }

    private CliResult Command(string appHost, IReadOnlyList<string> arguments)
    {
        var (name, command) = (arguments[1], arguments[2]);

        if (!_appHosts.TryGetValue(appHost, out var resources) || !resources.ContainsKey(name))
            return Failed($"Unknown resource {name}.");

        if (command.StartsWith("switch-", StringComparison.Ordinal))
            return Switch(name, command["switch-".Length..], ValueAfter(arguments, "--value")!);

        resources[name] = command == "stop" ? "Finished" : Failing.Contains(name) ? "FailedToStart" : "Running";

        if (command == "start")
            OnResourceStarted?.Invoke(name);

        return Ok();
    }

    private CliResult Switch(string resource, string dependency, string target)
    {
        if (target == "nowhere")
            return Failed($"'{target}' is not one of: local, dev.");

        if (!_targets.TryGetValue(resource, out var targets))
            _targets[resource] = targets = [];

        targets[dependency] = target;

        return Ok();
    }
}
