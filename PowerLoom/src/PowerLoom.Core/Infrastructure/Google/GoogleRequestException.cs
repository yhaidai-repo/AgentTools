namespace PowerLoom.Infrastructure.Google;

// Google refused a call (a bad client, an expired or revoked sign-in, no access) or couldn't be reached.
public sealed class GoogleRequestException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}
