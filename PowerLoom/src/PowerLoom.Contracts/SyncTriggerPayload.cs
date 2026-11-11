namespace PowerLoom.Contracts;

// What a sync knows about the event, kept with it and handed to the flows it starts: a bug batch or a new PBI has
// `PbiId` (the bugs' parent, or the PBI itself), a pull request has `PrId` and the commit it was seen
// at, and new comments the ADO threads they are in. `Bugs`: the bugs of a batch.
public sealed record SyncTriggerPayload(string Title, string Description, int? PbiId = null, int? PrId = null, string? Commit = null, IReadOnlyList<int>? Threads = null, IReadOnlyList<SyncTriggerBug>? Bugs = null);
