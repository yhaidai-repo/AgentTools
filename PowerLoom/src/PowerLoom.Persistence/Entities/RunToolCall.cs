namespace PowerLoom.Persistence.Entities;

// One tool call of an agent run: which tool, whether it worked, how long it took and, for an error, a short text. Never the
// call's inputs or its data (they can hold secrets); the data access log has the requests. Written once per run, in a batch.
public partial class RunToolCall
{
    public long Id { get; set; }

    public string Vault { get; set; } = null!;

    public string AgentId { get; set; } = null!;

    public long RunId { get; set; }

    public string Tool { get; set; } = null!;

    public bool Ok { get; set; }

    public int DurationMs { get; set; }

    // At most 300 characters; null for a call that worked.
    public string? Error { get; set; }

    public DateTime CalledAt { get; set; }

    public virtual Vault VaultNavigation { get; set; } = null!;
}
