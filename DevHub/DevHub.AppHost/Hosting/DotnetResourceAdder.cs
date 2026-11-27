using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

internal sealed class DotnetResourceAdder : IResourceAdder
{
    public ResourceType Type => ResourceType.Dotnet;

    public IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context)
    {
        var project = AddProject(context);

        if (context.Resource.LaunchProfile is null)
        {
            project.WithManifestHttpEndpoint(context.Resource);
        }

        project.WithManifestSettings(context);

        return project;
    }

    private static IResourceBuilder<ProjectResource> AddProject(ResourceContext context)
    {
        var path = context.ResourcePath;
        var profile = File.Exists(path) ? context.Resource.LaunchProfile : null;

        var project = profile is null
            ? context.Builder.AddProject(context.Name, path, options =>
            {
                options.ExcludeLaunchProfile = true;
                options.ExcludeKestrelEndpoints = true;
            })
            : context.Builder.AddProject(context.Name, path, profile);

        return project.WithoutProxy();
    }
}
