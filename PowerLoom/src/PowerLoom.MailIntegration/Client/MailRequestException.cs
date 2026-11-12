namespace PowerLoom.MailIntegration.Client;

// A mailbox or its sign-in refused a request; the message says why, in words the page can show.
public sealed class MailRequestException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}
