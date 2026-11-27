using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Connection;

// Configuration → integrations → Mail (plan AD): the OAuth apps, the vault's mailboxes (connect, change, disconnect), the test of a
// mailbox, and what the page may see (MailSummary: ids and flags, never a secret, token or password). Every change of the settings is one
// MailSettingsStore.UpdateAsync, so it can't overwrite a concurrent change.
public sealed class MailConnection(MailSettingsStore settings, MailStateStore states, MailLedger ledger, IMailboxReaders readers, MailTokenCache tokens, IOptions<MailOptions> options, PowerLoomDbContext db)
{
    public async Task<MailSummary> SummaryAsync(string vault, CancellationToken cancellation)
    {
        var all = await settings.ReadAsync(vault, cancellation);
        var parked = await ledger.FailedCountsAsync(vault, all.Mailboxes.Select(mailbox => mailbox.Id).ToList(), cancellation);
        var mailboxes = new List<MailboxSummary>();

        foreach (var mailbox in all.Mailboxes)
            mailboxes.Add(MailboxSummaryOf(mailbox, await states.ReadAsync(vault, mailbox.Id, cancellation), parked.GetValueOrDefault(mailbox.Id)));

        return new MailSummary(OAuthSummary(all.OAuth), mailboxes, MailSignIn.RedirectUriOf(options.Value.PublicBaseUrl));
    }

    public Task SaveOAuthAsync(string vault, SaveMailOAuthRequest request, CancellationToken cancellation)
    {
        return settings.UpdateAsync(vault, all => (0, ApplyOAuth(all.OAuth, request)), cancellation);
    }

    public Task<Outcome<MailboxSummary>> SaveMailboxAsync(string vault, SaveMailboxRequest request, CancellationToken cancellation)
    {
        return settings.UpdateAsync(vault, all => SaveMailbox(all, request), cancellation);
    }

    public async Task<Outcome<string>> RemoveMailboxAsync(string vault, string id, CancellationToken cancellation)
    {
        var removed = await settings.UpdateAsync(vault, all => RemoveMailbox(all, vault, id), cancellation);

        if (removed.Ok)
            await ForgetAsync(vault, id, cancellation);

        return removed;
    }

    public async Task<Outcome<MailboxCheck>> TestAsync(string vault, string id, CancellationToken cancellation)
    {
        var mailbox = (await settings.ReadAsync(vault, cancellation)).Mailboxes.SingleOrDefault(entry => entry.Id == id);

        if (mailbox is null)
            return Outcome<MailboxCheck>.Failure(Problem.NotFound($"Mailbox {id} isn't connected to {vault}."));

        if (!mailbox.IsConnected)
            return Outcome<MailboxCheck>.Success(new MailboxCheck(false, "Not connected yet: sign in (Gmail, Microsoft 365) or fill in the IMAP server."));

        return Outcome<MailboxCheck>.Success(await CheckAsync(vault, mailbox, cancellation));
    }

    private async Task<MailboxCheck> CheckAsync(string vault, MailboxConnection mailbox, CancellationToken cancellation)
    {
        try
        {
            await using var reader = readers.For(vault, mailbox);

            await reader.CheckAsync(cancellation);

            return new MailboxCheck(true, $"Signed in; {(string.IsNullOrWhiteSpace(mailbox.Folder) ? "the Inbox" : mailbox.Folder)} opens.");
        }
        catch (MailRequestException error)
        {
            return new MailboxCheck(false, error.Message);
        }
    }

    // A mailbox that goes takes its sync state, its cached token and the mails it recorded with it.
    private async Task ForgetAsync(string vault, string id, CancellationToken cancellation)
    {
        await states.DeleteAsync(vault, id, cancellation);
        tokens.Forget(id);
        await db.MailMessages.Where(row => row.Vault == vault && row.MailboxId == id).ExecuteDeleteAsync(cancellation);
    }

    private static bool ApplyOAuth(MailOAuthClients clients, SaveMailOAuthRequest request)
    {
        clients.GoogleClientId = (request.GoogleClientId ?? "").Trim();
        clients.GoogleClientSecret = KeptOr(clients.GoogleClientSecret, request.GoogleClientSecret);
        clients.MicrosoftClientId = (request.MicrosoftClientId ?? "").Trim();
        clients.MicrosoftClientSecret = KeptOr(clients.MicrosoftClientSecret, request.MicrosoftClientSecret);
        clients.MicrosoftTenant = string.IsNullOrWhiteSpace(request.MicrosoftTenant) ? "common" : request.MicrosoftTenant.Trim();

        return true;
    }

    private static (Outcome<MailboxSummary>, bool) SaveMailbox(MailSettings all, SaveMailboxRequest request)
    {
        var existing = request.Id is null ? null : all.Mailboxes.SingleOrDefault(mailbox => mailbox.Id == request.Id);
        var problem = ProblemOf(request, existing, all);

        if (problem is not null)
            return (Outcome<MailboxSummary>.Failure(problem), false);

        var mailbox = existing ?? new MailboxConnection { Id = $"mbx-{Guid.NewGuid():N}"[..12] };

        if (existing is null)
            all.Mailboxes.Add(mailbox);

        Apply(mailbox, request);

        return (Outcome<MailboxSummary>.Success(MailboxSummaryOf(mailbox, null, 0)), true);
    }

    private static (Outcome<string>, bool) RemoveMailbox(MailSettings all, string vault, string id)
    {
        var mailbox = all.Mailboxes.SingleOrDefault(entry => entry.Id == id);

        if (mailbox is null)
            return (Outcome<string>.Failure(Problem.NotFound($"Mailbox {id} isn't connected to {vault}.")), false);

        all.Mailboxes.Remove(mailbox);
        all.Pending.RemoveAll(entry => entry.MailboxId == id);

        return (Outcome<string>.Success(mailbox.Name), true);
    }

    private static Problem? ProblemOf(SaveMailboxRequest request, MailboxConnection? existing, MailSettings all)
    {
        if (request.Id is not null && existing is null)
            return Problem.NotFound($"Mailbox {request.Id} isn't connected any more.");

        if (string.IsNullOrWhiteSpace(request.Name))
            return Problem.Invalid("A mailbox needs a name.");

        if (!MailboxKinds.All.Contains(request.Kind))
            return Problem.Invalid($"Kind \"{request.Kind}\" isn't one of: {string.Join(", ", MailboxKinds.All)}.");

        if (all.Mailboxes.Any(other => other.Id != existing?.Id && string.Equals(other.Name, request.Name.Trim(), StringComparison.OrdinalIgnoreCase)))
            return Problem.Conflict($"The vault already has a mailbox named \"{request.Name.Trim()}\".");

        return request.Kind == MailboxKinds.Imap ? ImapProblem(request, existing) : null;
    }

    private static Problem? ImapProblem(SaveMailboxRequest request, MailboxConnection? existing)
    {
        if (string.IsNullOrWhiteSpace(request.ImapHost) || string.IsNullOrWhiteSpace(request.ImapUser))
            return Problem.Invalid("An IMAP mailbox needs a host and a user.");

        if (request.ImapPort is < 1 or > 65535)
            return Problem.Invalid("The IMAP port is a number from 1 to 65535.");

        var smtp = SmtpProblem(request);

        if (smtp is not null)
            return smtp;

        var saved = existing is { Kind: MailboxKinds.Imap } && existing.ImapPassword.Length > 0;

        if (!string.IsNullOrWhiteSpace(request.ImapPassword))
            return null;

        if (!saved)
            return Problem.Invalid("An IMAP mailbox needs its app password.");

        return MovesToAnotherServer(request, existing!) ? Problem.Invalid("The IMAP host, port or user changed: enter the app password again. The saved one is never sent to another server or account.") : null;
    }

    private static Problem? SmtpProblem(SaveMailboxRequest request)
    {
        if (request.SmtpPort is < 1 or > 65535)
            return Problem.Invalid("The SMTP port is a number from 1 to 65535.");

        if (request.SmtpSecurity is not null && !SmtpSecurities.All.Contains(request.SmtpSecurity))
            return Problem.Invalid($"SMTP security \"{request.SmtpSecurity}\" isn't one of: {string.Join(", ", SmtpSecurities.All)}.");

        return null;
    }

    private static bool MovesToAnotherServer(SaveMailboxRequest request, MailboxConnection saved)
    {
        return !string.Equals(request.ImapHost!.Trim(), saved.ImapHost, StringComparison.OrdinalIgnoreCase)
            || !string.Equals(request.ImapUser!.Trim(), saved.ImapUser, StringComparison.Ordinal)
            || (request.ImapPort ?? 993) != saved.ImapPort
            || SendsToAnotherSmtpServer(request, saved);
    }

    // The app password also goes to the SMTP server: a new one needs it entered again.
    private static bool SendsToAnotherSmtpServer(SaveMailboxRequest request, MailboxConnection saved)
    {
        var host = request.SmtpHost?.Trim() ?? "";

        return host.Length > 0 && (!string.Equals(host, saved.SmtpHost, StringComparison.OrdinalIgnoreCase) || (request.SmtpPort ?? saved.SmtpPort) != saved.SmtpPort);
    }

    // A changed kind starts clean: a Gmail token means nothing to an IMAP mailbox.
    private static void Apply(MailboxConnection mailbox, SaveMailboxRequest request)
    {
        var kindChanged = mailbox.Kind != request.Kind;

        mailbox.Name = request.Name.Trim();
        mailbox.Kind = request.Kind;
        mailbox.Enabled = request.Enabled;
        mailbox.Folder = (request.Folder ?? "").Trim();
        mailbox.LinkJobSubjects = request.LinkJobSubjects is null ? mailbox.LinkJobSubjects : CleanSubjects(request.LinkJobSubjects);

        if (kindChanged)
            Reset(mailbox);

        if (request.Kind == MailboxKinds.Imap)
            ApplyImap(mailbox, request);
    }

    private static List<string> CleanSubjects(IEnumerable<string> subjects)
    {
        return subjects.Select(subject => subject.Trim()).Where(subject => subject.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static void ApplyImap(MailboxConnection mailbox, SaveMailboxRequest request)
    {
        mailbox.ImapHost = request.ImapHost!.Trim();
        mailbox.ImapPort = request.ImapPort ?? 993;
        mailbox.ImapSsl = request.ImapSsl ?? true;
        mailbox.ImapUser = request.ImapUser!.Trim();
        mailbox.DmarcAuthservId = request.DmarcAuthservId is null ? mailbox.DmarcAuthservId : request.DmarcAuthservId.Trim();
        mailbox.ImapPassword = KeptOr(mailbox.ImapPassword, request.ImapPassword);
        mailbox.Account = mailbox.ImapUser;
        ApplySmtp(mailbox, request);
    }

    // Left out = the saved SMTP settings stay; an empty host turns sending off.
    private static void ApplySmtp(MailboxConnection mailbox, SaveMailboxRequest request)
    {
        mailbox.SmtpHost = request.SmtpHost is null ? mailbox.SmtpHost : request.SmtpHost.Trim();
        mailbox.SmtpPort = request.SmtpPort ?? mailbox.SmtpPort;
        mailbox.SmtpSecurity = request.SmtpSecurity ?? mailbox.SmtpSecurity;
    }

    private static void Reset(MailboxConnection mailbox)
    {
        mailbox.RefreshToken = "";
        mailbox.Account = "";
        mailbox.ImapHost = "";
        mailbox.ImapUser = "";
        mailbox.ImapPassword = "";
        mailbox.SmtpHost = "";
        mailbox.SmtpPort = SmtpSecurities.DefaultPort;
        mailbox.SmtpSecurity = SmtpSecurities.Tls;
    }

    private static string KeptOr(string saved, string? entered) => string.IsNullOrWhiteSpace(entered) ? saved : entered.Trim();

    private static MailOAuthSummary OAuthSummary(MailOAuthClients clients)
    {
        return new MailOAuthSummary(clients.GoogleClientId, clients.GoogleClientSecret.Length > 0, clients.MicrosoftClientId, clients.MicrosoftClientSecret.Length > 0, clients.MicrosoftTenant);
    }

    private static MailboxSummary MailboxSummaryOf(MailboxConnection mailbox, MailboxState? state, int parked)
    {
        return new MailboxSummary(mailbox.Id, mailbox.Name, mailbox.Kind, mailbox.Enabled, mailbox.Folder, mailbox.Account, mailbox.IsConnected, mailbox.ImapHost, mailbox.ImapPort, mailbox.ImapSsl, mailbox.ImapUser, mailbox.ImapPassword.Length > 0, mailbox.SmtpHost, mailbox.SmtpPort, mailbox.SmtpSecurity, mailbox.CanSend(), mailbox.LinkJobSubjects, mailbox.DmarcAuthservId, state?.LastRunAt, state?.LastError, state?.LastHandled ?? 0, state?.LastFailed ?? 0, parked);
    }
}
