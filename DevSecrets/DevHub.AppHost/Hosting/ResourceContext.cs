using DevHub.AppHost.Models;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Hosting;

internal sealed record ResourceContext(HostContext Host, string Name, ResourceManifest Resource)
{
    public IDistributedApplicationBuilder Builder => Host.Builder;

    public ValuesStore Values => Host.Values;

    public string ManifestDirectory => Host.Loaded.Directory;

    // The repo folder of the resource; the manifest folder when it names no repo.
    public string BaseDirectory => ResolveBaseDirectory();

    // Where the resource says it is. It may not exist yet (an uncloned repo): PathChecks refuses the start of that one resource.
    public string ResourcePath => Path.GetFullPath(Path.Combine(BaseDirectory, Resource.Path));

    private string ResolveBaseDirectory()
    {
        if (Resource.Repo is null)
        {
            return ManifestDirectory;
        }

        return Path.GetFullPath(Path.Combine(ManifestDirectory, Host.Project.Repos[Resource.Repo]));
    }
}
