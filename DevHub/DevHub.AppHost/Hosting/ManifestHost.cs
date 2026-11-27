using DevHub.AppHost.Hooks;
using DevHub.AppHost.Models;
using DevHub.AppHost.Values;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hosting;

internal static class ManifestHost
{
    private static readonly IReadOnlyDictionary<ResourceType, IResourceAdder> Adders = new IResourceAdder[]
    {
        new DotnetResourceAdder(),
        new NodeResourceAdder(),
        new DenoResourceAdder(),
        new ExeResourceAdder(),
        new ContainerResourceAdder(),
    }.ToDictionary(adder => adder.Type);

    public static IReadOnlyDictionary<string, IResourceBuilder<IResourceWithWaitSupport>> AddManifest(
        this IDistributedApplicationBuilder builder,
        LoadedManifest loaded,
        ValuesFiles valuesFiles,
        ResourceConfigs configs,
        string toolDirectory)
    {
        var values = new ValuesStore(valuesFiles, loaded.Environment);
        var host = new HostContext(builder, loaded, values, configs, new HookEnvironment(), new HookGate(), toolDirectory, valuesFiles.Folder);

        values.Register(builder, loaded.Manifest);

        var resources = loaded.Manifest.Resources.Where(resource => resource.Value.IsRunnable).ToDictionary(
            resource => resource.Key,
            resource => Adders[resource.Value.Type].Add(new ResourceContext(host, resource.Key, resource.Value)));

        AddDependencies(loaded.Manifest, resources);
        AddDependencyStarter(builder, loaded.Manifest);
        builder.AddExternalNodes(loaded.Manifest.External);

        return resources;
    }

    private static void AddDependencyStarter(IDistributedApplicationBuilder builder, ProjectManifest manifest)
    {
        var dependencies = manifest.Resources
            .Where(resource => resource.Value.DependsOn.Length > 0)
            .ToDictionary(resource => resource.Key, resource => resource.Value.DependsOn);

        if (dependencies.Count == 0)
        {
            return;
        }

        builder.Services.AddSingleton<IHostedService>(services => new DependencyStarter(
            services.GetRequiredService<ResourceNotificationService>(),
            services.GetRequiredService<ResourceCommandService>(),
            services.GetRequiredService<DistributedApplicationModel>(),
            dependencies,
            services.GetRequiredService<ILogger<DependencyStarter>>()));
    }

    // Started after what they depend on is ready; Aspire waits for a resource that is started explicitly too.
    private static void AddDependencies(ProjectManifest manifest, Dictionary<string, IResourceBuilder<IResourceWithWaitSupport>> resources)
    {
        foreach (var (name, resource) in manifest.Resources.Where(resource => resource.Value.IsRunnable))
        {
            foreach (var dependency in resource.DependsOn)
            {
                resources[name].WaitFor(resources[dependency]);
            }
        }
    }
}
