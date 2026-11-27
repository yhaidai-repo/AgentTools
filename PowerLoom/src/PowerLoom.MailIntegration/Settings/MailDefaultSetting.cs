namespace PowerLoom.MailIntegration.Settings;

// The mailbox PowerLoom's own mail goes from, once more than one mailbox can send (global key `mailDefault`).
public sealed class MailDefaultSetting
{
    public const string Key = "mailDefault";

    public string Vault { get; set; } = "";

    public string MailboxId { get; set; } = "";
}
