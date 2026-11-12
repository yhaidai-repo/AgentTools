namespace PowerLoom.MailIntegration.Settings;

// The kinds of mailbox a vault can connect (plan AD). The words are the ones the API and the stored settings use.
public static class MailboxKinds
{
    public const string Gmail = "gmail";

    public const string Microsoft365 = "microsoft365";

    public const string Imap = "imap";

    public static readonly IReadOnlyList<string> All = [Gmail, Microsoft365, Imap];

    public static bool IsOAuth(string kind) => kind is Gmail or Microsoft365;
}
