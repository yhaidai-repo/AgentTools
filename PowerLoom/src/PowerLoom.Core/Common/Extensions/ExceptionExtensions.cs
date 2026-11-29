namespace PowerLoom.Common.Extensions;

public static class ExceptionExtensions
{
    // An unreachable or slow runner (a timeout is a cancelled request); the caller's own cancellation is not one.
    public static bool IsRunnerFailure(this Exception error, CancellationToken cancellation)
    {
        return error is HttpRequestException or TimeoutException || (error is OperationCanceledException && !cancellation.IsCancellationRequested);
    }
}
