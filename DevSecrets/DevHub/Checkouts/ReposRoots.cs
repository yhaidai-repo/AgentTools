using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Checkouts;

// The folders a checkout to build from may be in: DevHub:ReposRoot, else the parent folders of the project's mapped
// checkouts. A whole drive is never one of them.
public sealed class ReposRoots(IOptions<DevHubOptions> options)
{
    public IReadOnlyList<string> Of(ProjectStack stack)
    {
        if (options.Value.ReposRoot is { Length: > 0 } configured)
            return [RealPath.Of(configured)];

        return MappedCheckouts(stack)
            .Select(Path.GetDirectoryName)
            .OfType<string>()
            .Where(parent => Directory.Exists(parent) && Path.GetDirectoryName(parent) is not null)
            .Select(RealPath.Of)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    // What a checkout named as `repo` must be.
    public CheckoutRule RuleFor(ProjectStack stack, RepoCheckout repo, string branch) =>
        new(branch, Of(stack), repo.Key, FullPath(stack, repo.Path));

    private static IEnumerable<string> MappedCheckouts(ProjectStack stack) =>
        (stack.Files.ReadMap()["repos"] as JsonObject ?? [])
            .Select(repo => repo.Value?.ToString())
            .OfType<string>()
            .Select(folder => FullPath(stack, folder));

    // map.json folders are relative to the project folder.
    private static string FullPath(ProjectStack stack, string folder) =>
        Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.Combine(stack.Project.Directory, folder)));
}
