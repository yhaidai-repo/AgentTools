namespace PowerLoom.Contracts;

// One bug of a batch: what the start nodes need to know about it (`Description` is the repro steps, in Markdown).
public sealed record SyncTriggerBug(int AdoId, string Title, string Description);
