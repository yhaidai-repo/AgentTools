namespace PowerLoom.Features.Tasks.AccessRequests.Models;

// The human task of the request; `Created` is false when an open one for the resource was reused.
public sealed record AccessRequested(string Id, bool Created);
