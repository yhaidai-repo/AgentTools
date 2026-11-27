using DevHub.AppHost.Hooks;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// Path is the image ("name" or "name:tag"). The port is published on the host; TargetPort is the one inside the
// container (default: the same number, which the image must then be told to listen on, usually through Args).
internal sealed class ContainerResourceAdder : IResourceAdder
{
    private const string DefaultTag = "latest";

    public ResourceType Type => ResourceType.Container;

    public IResourceBuilder<IResourceWithWaitSupport> Add(ResourceContext context)
    {
        var (image, tag) = SplitImage(context.Resource.Path);

        var container = context.Builder
            .AddContainer(context.Name, image, tag)
            .WithArgs(context.Resource.Args);

        AddMounts(container, context);

        container.WithManifestPorts(context.Resource);
        container.WithManifestSettings(context);

        return container;
    }

    private static (string Image, string Tag) SplitImage(string path)
    {
        var separator = path.LastIndexOf(':');

        return separator > path.LastIndexOf('/') && separator > 0
            ? (path[..separator], path[(separator + 1)..])
            : (path, DefaultTag);
    }

    private static void AddMounts(IResourceBuilder<ContainerResource> container, ResourceContext context)
    {
        foreach (var mount in context.Resource.Mounts)
        {
            container.WithBindMount(MountSource(context, mount), mount.Target, mount.ReadOnly);
        }
    }

    public static string MountSource(ResourceContext context, MountManifest mount)
    {
        var tokens = new Dictionary<string, string>
        {
            ["toolDir"] = context.Host.ToolDirectory,
            ["manifestDir"] = context.ManifestDirectory,
        };

        return Path.GetFullPath(Path.Combine(context.ManifestDirectory, HookTokens.Expand(mount.Source, tokens)));
    }
}
