namespace PowerLoom.Infrastructure.Backlog.Models;

// What BacklogFiles.Move did with a file or folder.
public enum MoveResult
{
    Moved,

    // Nothing at the source and something at the target: an earlier move or render already placed it.
    AlreadyThere,

    SourceMissing,

    // Something else is at the target, or the target is inside the source; nothing was changed.
    TargetTaken,
}
