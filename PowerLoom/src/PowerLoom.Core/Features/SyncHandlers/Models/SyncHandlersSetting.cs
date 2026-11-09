namespace PowerLoom.Features.SyncHandlers.Models;

// Which app handles each of a vault's syncs: "management" (the sync queues agent tasks, today's behaviour) or "flow" (the sync
// raises events for the flows that listen to them).
public sealed record SyncHandlersSetting(string Ado, string Pr);
