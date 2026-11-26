using System.Text.RegularExpressions;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Projects;

// A project by its key. None = DevHub's default project (DevHub:ProjectDir); the others are the folders of
// <values>/projects that hold a manifest.json.
public sealed partial class ProjectLocator(IOptions<DevHubOptions> options, StackFolders folders)
{
    private const string ProjectsFolder = "projects";

    public string DefaultKey => Path.GetFileName(Path.TrimEndingDirectorySeparator(Path.GetFullPath(options.Value.ProjectDir))).ToLowerInvariant();

    // Every project there is: the default one and the folders of <values>/projects with a manifest.
    public IEnumerable<string> Keys()
    {
        var projects = Path.Combine(options.Value.ValuesDir, ProjectsFolder);
        var others = Directory.Exists(projects)
            ? Directory.GetDirectories(projects).Select(folder => Path.GetFileName(folder)).Where(IsProject)
            : [];

        return others.Select(key => key.ToLowerInvariant()).Prepend(DefaultKey).Distinct();
    }

    public HubResult<ProjectContext> Find(string? project)
    {
        if (string.IsNullOrWhiteSpace(project) || string.Equals(project, DefaultKey, StringComparison.OrdinalIgnoreCase))
            return HubResult<ProjectContext>.Ok(new ProjectContext(DefaultKey, options.Value.ProjectDir, folders.StackDir));

        // The key becomes part of folder paths.
        if (!ProjectKey().IsMatch(project))
            return HubResult<ProjectContext>.From(HubResult.Invalid($"Invalid project: {project}"));

        return FindOther(project.ToLowerInvariant());
    }

    private HubResult<ProjectContext> FindOther(string key)
    {
        var directory = Path.Combine(options.Value.ValuesDir, ProjectsFolder, key);

        if (!File.Exists(Path.Combine(directory, "manifest.json")))
            return HubResult<ProjectContext>.From(HubResult.NotFound($"No project {key}: {directory} has no manifest.json."));

        return HubResult<ProjectContext>.Ok(new ProjectContext(key, directory, Path.Combine(folders.StackDir, ProjectsFolder, key)));
    }

    private bool IsProject(string key) =>
        ProjectKey().IsMatch(key) && File.Exists(Path.Combine(options.Value.ValuesDir, ProjectsFolder, key, "manifest.json"));

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9_-]*$")]
    private static partial Regex ProjectKey();
}
