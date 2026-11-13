namespace PowerLoom.Infrastructure.Backlog.Models;

// What the move reads of an item: its place now, and the two flow markers of its data that decide where it belongs. (Not the
// whole data: the move reads every item of a vault.)
public sealed class MoveItem
{
    public string Id { get; set; } = null!;

    public string Kind { get; set; } = null!;

    public int PbiId { get; set; }

    public string? VaultPath { get; set; }

    public string? ExecutionId { get; set; }

    public string? FlowId { get; set; }
}
