namespace PowerLoom.Features.Status.Models;

// A status read of the cache: when it started, and the read itself (started by the first caller, shared by the others).
public sealed record CachedStatus(DateTimeOffset StartedAt, Lazy<Task<SystemStatus>> Read);
