using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

internal interface IResourceAdder
{
    ResourceType Type { get; }

    IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context);
}
