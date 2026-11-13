using DevHub.AppHost.Health;
using DevHub.AppHost.Hooks;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// What every resource gets, whatever its type: explicit start, a fixed port without the Aspire proxy,
// a health check, environment from the manifest, the switchable targets and the hooks.
internal static class ResourceWiring
{
    private const string HttpEndpoint = "http";
    private const string TcpEndpoint = "tcp";

    public static IResourceBuilder<T> WithManifestSettings<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResourceWithEndpoints, IResourceWithEnvironment
    {
        resource.WithExplicitStart();
        resource.WithManifestEnvironment(context);
        resource.WithRequiredEnvironment(context);
        resource.WithManifestHealth(context);
        resource.WithTargets(context);
        resource.WithStartSequence(context);
        resource.WithManifestHooks(context);

        return resource;
    }

    // Aspire proxies every endpoint by default, so the port other tools expect would not be the bound one.
    public static IResourceBuilder<T> WithoutProxy<T>(this IResourceBuilder<T> resource)
        where T : IResourceWithEndpoints
    {
        foreach (var endpointName in new[] { "http", "https" })
        {
            resource.WithEndpoint(endpointName, endpoint =>
            {
                endpoint.IsProxied = false;
                endpoint.TargetPort = endpoint.Port;
            }, createIfNotExists: false);
        }

        return resource;
    }

    // The primary port, and the further ones of a container (a management UI, for example).
    public static IResourceBuilder<T> WithManifestPorts<T>(
        this IResourceBuilder<T> resource, ResourceManifest manifest, string? portVariable = null)
        where T : IResourceWithEndpoints
    {
        foreach (var (name, extra) in manifest.ExtraPorts)
        {
            resource.WithEndpoint(port: extra.Port, targetPort: extra.TargetPort ?? extra.Port, scheme: HttpEndpoint, name: name, isProxied: false);
        }

        return resource.WithManifestHttpEndpoint(manifest, portVariable);
    }

    public static IResourceBuilder<T> WithManifestHttpEndpoint<T>(
        this IResourceBuilder<T> resource, ResourceManifest manifest, string? portVariable = null)
        where T : IResourceWithEndpoints
    {
        if (manifest.Port is not { } port)
        {
            return resource;
        }

        var scheme = IsTcpOnly(manifest) ? TcpEndpoint : HttpEndpoint;

        return resource.WithEndpoint(
            port: port, targetPort: manifest.TargetPort ?? port, scheme: scheme, name: scheme, env: portVariable, isProxied: false);
    }

    private static bool IsTcpOnly(ResourceManifest manifest) =>
        manifest.Type == ResourceType.Container && manifest.Health?.Url is null;

    private static IResourceBuilder<T> WithManifestEnvironment<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResourceWithEnvironment
    {
        // Resolved when the resource starts, so a @values: secret is not held in the app model.
        return resource.WithEnvironment(environment =>
        {
            foreach (var (name, raw) in context.Resource.Env)
            {
                environment.EnvironmentVariables[name] = context.Values.Resolve(raw);
            }

            foreach (var (name, value) in context.Host.Configs.Environment(context.Name).Concat(context.Host.HookEnvironment.For(context.Name)))
            {
                environment.EnvironmentVariables[name] = value;
            }
        });
    }
}
