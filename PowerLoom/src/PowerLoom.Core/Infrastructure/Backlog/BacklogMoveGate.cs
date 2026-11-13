namespace PowerLoom.Infrastructure.Backlog;

// Closed until the move of the existing notes into the tree has run at start (BacklogTreeMoveStartup opens it, whatever the
// move did), so no render writes into the tree while the notes are still being moved: Wolverine starts its queues before the
// move, and a render first would write fresh notes beside the ones the move is about to place.
public sealed class BacklogMoveGate
{
    private readonly TaskCompletionSource opened = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Open() => opened.TrySetResult();

    public Task WaitAsync(CancellationToken cancellation) => opened.Task.WaitAsync(cancellation);
}
