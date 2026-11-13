using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

// A missing path (a repo that is not cloned, a stale project file) stops the start of that one resource, with a message
// that says what to fix. The rest of the AppHost keeps working.
internal static class PathChecks
{
    public static void Verify(ResourceContext context)
    {
        if (PathIsAFile(context.Resource))
        {
            Require(context, context.ResourcePath, "'path' and 'repos'");
        }

        foreach (var mount in context.Resource.Mounts)
        {
            Require(context, ContainerResourceAdder.MountSource(context, mount), "'mounts'");
        }
    }

    // A container's path is an image and an exe's may be a command on PATH: only a project, a package folder, a Deno
    // folder or an exe given with a folder is a place in the repo.
    private static bool PathIsAFile(ResourceManifest resource) =>
        resource.Type is ResourceType.Dotnet or ResourceType.Node or ResourceType.Deno
        || (resource.Type == ResourceType.Exe && resource.Path.IndexOfAny(['/', '\\']) >= 0);

    private static void Require(ResourceContext context, string full, string setting)
    {
        if (!File.Exists(full) && !Directory.Exists(full))
        {
            throw new FileNotFoundException($"Resource '{context.Name}': '{full}' not found. Check {setting} in the manifest.", full);
        }
    }
}
