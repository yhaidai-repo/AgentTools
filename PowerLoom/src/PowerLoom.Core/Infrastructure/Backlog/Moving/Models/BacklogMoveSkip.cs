namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// Something the move left where it is, and why.
public sealed record BacklogMoveSkip(string Path, string Reason);
