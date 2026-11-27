using System.Collections.Concurrent;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Projects;
using DevSecrets.DevHub.Sources;

namespace DevSecrets.DevHub.Stacks;

// One ProjectStack per project, created when a project is first asked for.
public sealed class StackRegistry(ProjectLocator projects, DevSecretsFiles files, ILogger<ImportedSources> logger)
{
    private readonly ConcurrentDictionary<string, ProjectStack> _stacks = new();
    private readonly Lock _gate = new();
    private bool _areAllKnown;

    // Every project's stack. The first time, all projects are looked up, so a stack an earlier DevHub left is among them.
    public IReadOnlyCollection<ProjectStack> All
    {
        get
        {
            FindAll();

            return _stacks.Values.OrderBy(stack => stack.Key, StringComparer.Ordinal).ToArray();
        }
    }

    public HubResult<ProjectStack> Find(string? project)
    {
        var found = projects.Find(project);

        if (!found.IsSuccess)
            return HubResult<ProjectStack>.From(found.ToResult());

        var context = found.Value!;
        var stack = _stacks.GetOrAdd(context.Key, _ => new ProjectStack(context, files.ForProject(context.Directory), logger));

        return HubResult<ProjectStack>.Ok(stack);
    }

    private void FindAll()
    {
        lock (_gate)
        {
            if (_areAllKnown)
                return;

            foreach (var key in projects.Keys())
                Find(key);

            _areAllKnown = true;
        }
    }
}
