using Aspire.Hosting.JavaScript;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Path is the package folder. Args[0] is the package script (default "start"), the rest go to the script.
internal sealed class NodeResourceAdder : IResourceAdder
{
    private const string DefaultScript = "start";

    public ResourceType Type => ResourceType.Node;

    public IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context)
    {
        var script = context.Resource.Args.FirstOrDefault() ?? DefaultScript;

        var app = context.Builder
            .AddJavaScriptApp(context.Name, context.ResourcePath, script)
            .WithNpm(install: false);

        if (context.Resource.Args.Length > 1)
        {
            app.WithArgs(context.Resource.Args[1..]);
        }

        app.WithManifestHttpEndpoint(context.Resource, portVariable: "PORT");
        app.WithManifestSettings(context);

        return app;
    }
}
