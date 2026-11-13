using DevHub.AppHost.Health;
using DevHub.AppHost.Models;
using Microsoft.Extensions.DependencyInjection;

namespace DevHub.AppHost.Hosting;

internal static class ExternalNodes
{
    public static void AddExternalNodes(this IDistributedApplicationBuilder builder, IEnumerable<ExternalNode> nodes)
    {
        foreach (var node in nodes)
        {
            builder.AddExternalNode(node);
        }
    }

    private static void AddExternalNode(this IDistributedApplicationBuilder builder, ExternalNode node)
    {
        var resource = builder.AddResource(new ExternalNodeResource(node.Name))
            .WithInitialState(new CustomResourceSnapshot
            {
                ResourceType = "External",
                State = KnownResourceStates.Running,
                Properties = [],
                Urls = [new UrlSnapshot("link", node.Url, IsInternal: false)],
            })
            .ExcludeFromManifest();

        if (node.Health is null)
        {
            return;
        }

        var checkName = $"{node.Name}-check";
        var healthUrl = new Uri(new Uri(node.Url), node.Health);

        builder.Services.AddHealthChecks().AddCheck(checkName, new HttpUrlHealthCheck(healthUrl));
        resource.WithHealthCheck(checkName);
    }
}
