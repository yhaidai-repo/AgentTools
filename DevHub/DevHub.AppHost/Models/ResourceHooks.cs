namespace DevHub.AppHost.Models;

internal sealed record ResourceHooks
{
    // Before the resource is built (patching the source, recording which source it is).
    public List<HookReference> BeforeBuild { get; init; } = [];

    // Before the resource starts, after its build.
    public List<HookReference> BeforeStart { get; init; } = [];

    // Once the resource is ready.
    public List<HookReference> AfterStart { get; init; } = [];

    // After the resource stopped.
    public List<HookReference> AfterStop { get; init; } = [];

    public IEnumerable<HookReference> All => [.. BeforeBuild, .. BeforeStart, .. AfterStart, .. AfterStop];
}
