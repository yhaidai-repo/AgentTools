using PowerLoom.Features.GoogleAccount;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Connection;

// The vault's Google client was replaced (user decision 2026-11-29: Gmail mailboxes sign in with it): the refresh tokens of its Gmail
// mailboxes, and their unfinished sign-ins, belong to the old client. They are dropped, so each mailbox shows the not-signed-in state until it signs in again.
public sealed class GmailSignInsReset(MailSettingsStore settings, MailTokenCache tokens) : IGoogleClientChangeListener
{
    public async Task ClientChangedAsync(string vault, CancellationToken cancellation)
    {
        var reset = await settings.UpdateAsync(vault, ResetGmail, cancellation);

        foreach (var id in reset)
            tokens.Forget(id);
    }

    private static (List<string> Reset, bool Save) ResetGmail(MailSettings all)
    {
        var gmail = all.Mailboxes.Where(mailbox => mailbox.Kind == MailboxKinds.Gmail).ToList();
        var signedIn = gmail.Where(mailbox => mailbox.RefreshToken.Length > 0).ToList();
        var pending = all.Pending.RemoveAll(entry => gmail.Any(mailbox => mailbox.Id == entry.MailboxId));

        signedIn.ForEach(mailbox => mailbox.RefreshToken = "");

        return (gmail.Select(mailbox => mailbox.Id).ToList(), signedIn.Count > 0 || pending > 0);
    }
}
