using DevHub.AppHost.Hosting;
using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

// A resource is ready when every condition of its "health" holds. Without one it is ready once started.
internal static class ManifestHealth
{
    public static IResourceBuilder<T> WithManifestHealth<T>(this IResourceBuilder<T> resource, ResourceContext context)
        where T : IResourceWithEndpoints
    {
        var health = context.Resource.Health;

        if (health is null)
        {
            return resource;
        }

        if (ManifestValidator.IsPath(health.Url))
        {
            return resource.WithHttpHealthCheck(health.Url!);
        }

        var conditions = Conditions(context, health);

        return conditions.Count == 0 ? resource : resource.WithRegisteredCheck(context, conditions);
    }

    private static IResourceBuilder<T> WithRegisteredCheck<T>(
        this IResourceBuilder<T> resource, ResourceContext context, IReadOnlyList<Func<IServiceProvider, IHealthCheck>> conditions)
        where T : IResourceWithEndpoints
    {
        var key = $"{context.Name}-ready";

        context.Builder.Services.AddHealthChecks().Add(new HealthCheckRegistration(
            key,
            services => new AllOfHealthCheck([.. conditions.Select(condition => condition(services))]),
            failureStatus: null,
            tags: null));

        return resource.WithHealthCheck(key);
    }

    private static List<Func<IServiceProvider, IHealthCheck>> Conditions(ResourceContext context, HealthManifest health)
    {
        var conditions = new List<Func<IServiceProvider, IHealthCheck>>();

        if (health.Url is not null)
        {
            conditions.Add(_ => new HttpUrlHealthCheck(() => new Uri(context.Values.ReadText(health.Url)), health.AnyResponse));
        }

        if (health.Log is not null)
        {
            conditions.Add(services => new LogLineHealthCheck(services.GetRequiredService<ResourceLoggerService>(), context.Name, health.Log));
        }

        if (health.Process is not null)
        {
            conditions.Add(_ => new ProcessHealthCheck(health.Process));
        }

        if (health.Tcp is { } port)
        {
            conditions.Add(_ => new TcpPortHealthCheck(port));
        }

        return conditions;
    }
}
