namespace PowerLoom.MailIntegration.Settings;

// How an IMAP mailbox's SMTP server is reached: TLS from the first byte (port 465) or STARTTLS that must succeed (port 587). There is no
// plain-text choice: the app password is sent after this.
public static class SmtpSecurities
{
    public const string Tls = "tls";

    public const string StartTls = "starttls";

    public const int DefaultPort = 465;

    public static readonly IReadOnlyList<string> All = [Tls, StartTls];
}
