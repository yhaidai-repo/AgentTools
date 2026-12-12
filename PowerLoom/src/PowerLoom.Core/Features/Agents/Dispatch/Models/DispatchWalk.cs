namespace PowerLoom.Features.Agents.Dispatch.Models;

// What a dispatch's walk over the open tasks did: how many it started, and where the next message goes on (null when the walk reached the end of the
// list or filled the batch).
public sealed record DispatchWalk(int Started, DispatchResume? Next);
