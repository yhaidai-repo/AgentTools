namespace PowerLoom.Features.SyncHandlers.Models;

// A sync left out (null) keeps its handler.
public sealed record SaveSyncHandlersRequest(string? Ado, string? Pr);
