using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// Sets a vault's mail settings up for a test as a whole. Production code never replaces them like this: every change is a conditional update.
internal static class MailSettingsStoreTestExtensions
{
    public static Task SaveAsync(this MailSettingsStore store, string vault, MailSettings settings, CancellationToken cancellation)
    {
        return store.UpdateAsync(vault, current =>
        {
            current.OAuth = settings.OAuth;
            current.Mailboxes = settings.Mailboxes;
            current.Pending = settings.Pending;
            current.LinkJob = settings.LinkJob;

            return (0, true);
        }, cancellation);
    }
}
