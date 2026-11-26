using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;

namespace DevSecrets.DevHub.Stacks;

// Everything DevHub keeps for one project's stack: its files, the one operation running on it and what it should run.
public sealed class ProjectStack
{
    private CancellationTokenSource _work = new();
    private Task _run = Task.CompletedTask;

    public ProjectStack(ProjectContext project, DevSecretsFiles files, ILogger<ImportedSources> logger)
    {
        Project = project;
        Files = files;
        Catalog = new ServiceCatalog(files);
        Repos = new LocalRepoBranches(files);
        Folders = StackFolders.At(project.StackDir);
        Imported = new ImportedSources(Folders, Repos, logger);
        Desired = new DesiredStateStore(project.StackDir);
        RestoreOperation();
    }

    public ProjectContext Project { get; }

    public string Key => Project.Key;

    public DevSecretsFiles Files { get; }

    public ServiceCatalog Catalog { get; }

    public LocalRepoBranches Repos { get; }

    public StackFolders Folders { get; }

    public ImportedSources Imported { get; }

    public DesiredStateStore Desired { get; }

    public StackOperationTracker Tracker { get; } = new();

    public StackGate Gate { get; } = new();

    // An AppHost start was sent and has not answered success: the AppHost may still come up.
    public bool StartUnconfirmed { get; set; }

    // The background operation, or a completed task.
    public Task Work => _run;

    // Called under the gate. The run handles its own failures; a stop cancels it and waits for it.
    public void RunInBackground(Func<CancellationToken, Task> run)
    {
        var work = new CancellationTokenSource();

        _work = work;
        _run = Task.Run(() => run(work.Token), CancellationToken.None);
    }

    // The stack's owner and time limit are in its state file: they hold after a restarted DevHub.
    private void RestoreOperation()
    {
        var desired = Desired.Load();

        if (desired?.ExpiresAt is null)
            return;

        Tracker.Restore(new StackOperation(StackPhase.Ready, desired.Requested, desired.Branch, desired.StartedAt, desired.ExpiresAt, null, desired.Owner));
    }

    public async Task CancelWorkAsync()
    {
        await _work.CancelAsync();

        try
        {
            await _run;
        }
        catch (OperationCanceledException)
        {
            // Cancelled before it started.
        }
    }
}
