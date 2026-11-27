using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Path is the folder of the Deno project; Args are the arguments of "deno" (for example "task", "start").
internal sealed class DenoResourceAdder : IResourceAdder
{
    private const string Command = "deno";

    public ResourceType Type => ResourceType.Deno;

    public IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context)
    {
        var deno = context.Builder.AddExecutable(context.Name, Command, context.ResourcePath, context.Resource.Args);

        deno.WithManifestHttpEndpoint(context.Resource, portVariable: "PORT");
        deno.WithManifestSettings(context);

        return deno;
    }
}
