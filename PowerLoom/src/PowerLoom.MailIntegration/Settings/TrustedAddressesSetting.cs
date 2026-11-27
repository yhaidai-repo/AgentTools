namespace PowerLoom.MailIntegration.Settings;

// The addresses PowerLoom may send its own mail to and act on mail from, for the whole PowerLoom (global key
// `mailTrusted`): exact addresses, lower-cased, no domains.
public sealed class TrustedAddressesSetting
{
    public const string Key = "mailTrusted";

    public List<string> Addresses { get; set; } = [];
}
