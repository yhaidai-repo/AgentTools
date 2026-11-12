using PowerLoom.Contracts;

namespace PowerLoom.Features.Pbis.Notes;

// On the vault's queue, like the PBI's notes: one task's notes at a time per vault.
public static class RenderTaskNotesHandler
{
    public static async Task Handle(TaskChanged message, TaskNotesRenderer renderer, ILogger<TaskChanged> logger, CancellationToken cancellation)
    {
        await renderer.RenderAsync(message.ItemId, cancellation);
        logger.LogInformation("notes {ItemId} rendered", message.ItemId);
    }
}
