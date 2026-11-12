namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// One file or folder to move, from where it is to where the tree puts it (paths relative to the vault's backlog). A step with
// `DatabaseOnly` finishes a move that crashed after the file was moved: the file is at the target already, and the stored path
// still names the source.
public sealed record BacklogMoveStep(MoveKind Kind, string From, string To, bool DatabaseOnly = false);
