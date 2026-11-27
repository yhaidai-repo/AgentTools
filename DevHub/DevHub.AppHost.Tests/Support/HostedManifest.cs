using DevHub.AppHost.Hooks;
using DevHub.AppHost.Hosting;
using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Tests.Support;

// A manifest added to a real Aspire app model that is only built, never run.
internal sealed class HostedManifest : IDisposable
{
    private readonly TempFolder folder;

    private HostedManifest(TempFolder folder, IDistributedApplicationBuilder builder, LoadedManifest loaded, IReadOnlyDictionary<string, IResourceBuilder<IResourceWithWaitSupport>> resources)
    {
        this.folder = folder;
        Builder = builder;
        Loaded = loaded;
        Resources = resources;
    }

    public IDistributedApplicationBuilder Builder { get; }

    public LoadedManifest Loaded { get; }

    public IReadOnlyDictionary<string, IResourceBuilder<IResourceWithWaitSupport>> Resources { get; }

    public string Directory => folder.Path;

    // Shared by the contexts a test builds, like the one of a real run.
    public HookGate Gate { get; } = new();

    public static HostedManifest Create(string manifestJson, Action<TempFolder>? addFiles = null, string? environment = null)
    {
        var folder = new TempFolder();

        addFiles?.Invoke(folder);

        var path = folder.Write("manifest.json", manifestJson);
        var loaded = ManifestLoader.Load(path, environment);
        var builder = DistributedApplication.CreateBuilder(new DistributedApplicationOptions { Args = [], DisableDashboard = true });
        var resources = builder.AddManifest(loaded, new ValuesFiles(folder.Path), ResourceConfigs.None, toolDirectory: folder.Path);

        return new HostedManifest(folder, builder, loaded, resources);
    }

    public T Resource<T>(string name)
        where T : IResource =>
        Builder.Resources.OfType<T>().Single(resource => resource.Name == name);

    public void Dispose() => folder.Dispose();
}
