namespace PowerLoom.MailIntegration.Settings;

// A sign-in that was started and not finished: the callback finds it by `State`, which came back with the code, and trades the code
// with the PKCE `Verifier`. Gone after it finishes or expires.
public sealed class PendingAuthorisation
{
    public string State { get; set; } = "";

    public string MailboxId { get; set; } = "";

    public string Verifier { get; set; } = "";

    public string RedirectUri { get; set; } = "";

    public DateTime ExpiresAt { get; set; }
}
