namespace PowerLoom.Infrastructure.Google;

// Google refused a call (a bad client, an expired or revoked sign-in, no access) or couldn't be reached. The message is
// plain text for the user; ActivationUrl is the Google Cloud page that turns an API on, when Google named a safe one.
public sealed class GoogleRequestException(int status, string message, string? activationUrl = null) : Exception(message)
{
    public int Status { get; } = status;

    public string? ActivationUrl { get; } = activationUrl;
}
