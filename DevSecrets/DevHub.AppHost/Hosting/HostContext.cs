using DevHub.AppHost.Hooks;
using DevHub.AppHost.Models;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Hosting;

// What every resource of one AppHost run shares.
internal sealed record HostContext(
    IDistributedApplicationBuilder Builder,
    LoadedManifest Loaded,
    ValuesStore Values,
    ResourceConfigs Configs,
    HookEnvironment HookEnvironment,
    HookGate HookGate,
    string ToolDirectory,
    string ValuesDirectory)
{
    public ProjectManifest Project => Loaded.Manifest;
}
