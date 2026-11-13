using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Infrastructure.Backlog.Models;

// Where the items of one work item belong in its folder: a task under management/ or, when it belongs to a flow execution,
// under flows/<flow>/<execution>/ (the flow is the execution's, or the one the engine recorded on the task when the execution
// is gone); the items that are not tasks in their kind's folder.
public sealed class PbiPlaces(string folder, IReadOnlyDictionary<string, string> flowOfExecution)
{
    public string Folder { get; } = folder;

    public static bool IsTask(LocalItem item) => TaskActions.IsTask(item.Kind);

    public static bool IsTask(MoveItem item) => TaskActions.IsTask(item.Kind);

    // Where the item's note belongs.
    public Outcome<string> NoteOf(LocalItem item) => BacklogTree.Check(RawNoteOf(item.Id, item.Kind, FlowTasks.ExecutionIdOf(item.Data), FlowTasks.FlowIdOf(item.Data)));

    public Outcome<string> NoteOf(MoveItem item) => BacklogTree.Check(RawNoteOf(item.Id, item.Kind, item.ExecutionId, item.FlowId));

    // The folder of a task's runs and files: beside its note, wherever the note is now.
    public string TaskFolderOf(LocalItem item) => BacklogTree.TaskFolder(item.VaultPath ?? RawNoteOf(item.Id, item.Kind, FlowTasks.ExecutionIdOf(item.Data), FlowTasks.FlowIdOf(item.Data)));

    private string RawNoteOf(string id, string kind, string? executionId, string? flowId)
    {
        return TaskActions.IsTask(kind) ? BacklogTree.TaskNote(ContainerOf(executionId, flowId), id) : BacklogTree.ItemNote(Folder, id, kind);
    }

    private string ContainerOf(string? executionId, string? flowId)
    {
        var flow = executionId is not null && flowOfExecution.TryGetValue(executionId, out var found) ? found : flowId;

        return executionId is not null && flow is not null ? BacklogTree.ExecutionContainer(Folder, flow, executionId) : BacklogTree.ManagementContainer(Folder);
    }
}
