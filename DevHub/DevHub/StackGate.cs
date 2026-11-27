namespace DevSecrets.DevHub;

// Import, start and stop of the stack run one at a time: an import never purges what a start is about to use, and a stop never races an import.
public sealed class StackGate
{
    private readonly SemaphoreSlim _semaphore = new(1, 1);

    public Task WaitAsync(CancellationToken cancellationToken) => _semaphore.WaitAsync(cancellationToken);

    public void Release() => _semaphore.Release();
}
