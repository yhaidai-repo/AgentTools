namespace PowerLoom.Contracts;

// What a sync knows about the event, kept with it and handed to the flows it starts: a bug batch, a new PBI or an ADO Task has
// `PbiId` (the bugs' parent, the PBI itself, or the Task's top-level PBI), a pull request has `PrId` and the commit it was seen
// at, and new comments the ADO threads they are in. `Bugs`: the bugs of a batch.
public sealed record SyncTriggerPayload(string Title, string Description, int? PbiId = null, int? PrId = null, string? Commit = null, IReadOnlyList<int>? Threads = null, IReadOnlyList<SyncTriggerBug>? Bugs = null);
