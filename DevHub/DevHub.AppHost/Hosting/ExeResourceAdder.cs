using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Path is the command, found on PATH or given in full. It runs in the repo folder.
internal sealed class ExeResourceAdder : IResourceAdder
{
    public ResourceType Type => ResourceType.Exe;

    public IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context)
    {
        var exe = context.Builder
            .AddExecutable(context.Name, context.Resource.Path, context.BaseDirectory, context.Resource.Args);

        exe.WithManifestHttpEndpoint(context.Resource, portVariable: "PORT");
        exe.WithManifestSettings(context);

        return exe;
    }
}
