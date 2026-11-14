namespace DevHub.AppHost.Models;

// Path means: csproj (dotnet), package folder (node), folder (deno), command (exe) or image (container).
internal sealed record ResourceManifest
{
    public ResourceType Type { get; init; }

    public string? Note { get; init; }

    public string Path { get; init; } = "";

    public string? Repo { get; init; }

    // The primary published port. For a container, TargetPort is the port inside it (default: the same number).
    public int? Port { get; init; }

    public int? TargetPort { get; init; }

    public Dictionary<string, PortMapping> ExtraPorts { get; init; } = [];

    public string[] Args { get; init; } = [];

    public string? LaunchProfile { get; init; }

    public HealthManifest? Health { get; init; }

    public Dictionary<string, string> Env { get; init; } = [];

    // Environment variables that must hold this value when the resource starts (a user variable counts too).
    public Dictionary<string, string> RequiresEnv { get; init; } = [];

    // Projects of map.json ("<repo>/<path>") whose settings become this resource's environment.
    public string[] ConfigProjects { get; init; } = [];

    public string[] DependsOn { get; init; } = [];

    // The resource takes messages from the bus (a publisher only lists the bus in DependsOn).
    public bool ConsumesBus { get; init; }

    // What a start's config may set for this resource (for example "workers").
    public string[] Configurable { get; init; } = [];

    public List<MountManifest> Mounts { get; init; } = [];

    // Build a dotnet resource once, one at a time, before it starts: parallel builds of shared libraries collide.
    public bool Build { get; init; } = true;

    public ResourceHooks Hooks { get; init; } = new();

    // Without a path a resource is only configured (its map.json projects get settings, others may call it): never started.
    public bool IsRunnable => !string.IsNullOrWhiteSpace(Path);

    public Dictionary<string, TargetManifest> Targets { get; init; } = [];
}
