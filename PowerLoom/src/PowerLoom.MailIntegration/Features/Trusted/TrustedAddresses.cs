using Microsoft.Extensions.Options;
using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Features.Trusted.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.MailIntegration.Features.Trusted;

// The one check every mail feature asks (design powerloom-mail, stage 2): PowerLoom sends its own mail only to a trusted
// address and acts on received mail only from one. The report address from .env is always trusted. Trusted is not safe:
// the text of a trusted mail is still untrusted input.
public sealed class TrustedAddresses(PowerLoomDbContext db, IOptions<ReportAddressOptions> reportAddress)
{
    public const int MaxAddresses = 200;

    private string? ReportAddress => reportAddress.Value.IsConfigured ? reportAddress.Value.Address : null;

    public async Task<IReadOnlyList<string>> ListAsync(CancellationToken cancellation)
    {
        var setting = await GlobalSettings.ReadAsync<TrustedAddressesSetting>(db, TrustedAddressesSetting.Key, cancellation);

        return setting?.Addresses ?? [];
    }

    public async Task<TrustedAddressesSummary> SummaryAsync(CancellationToken cancellation)
    {
        var addresses = await ListAsync(cancellation);

        return new TrustedAddressesSummary(addresses, ReportAddress);
    }

    public async Task<Outcome<TrustedAddressesSummary>> SaveAsync(SaveTrustedAddressesRequest request, CancellationToken cancellation)
    {
        var addresses = AddressesOf(request);

        if (!addresses.Ok)
            return Outcome<TrustedAddressesSummary>.Failure(addresses.Problem);

        await GlobalSettings.SaveAsync(db, TrustedAddressesSetting.Key, new TrustedAddressesSetting { Addresses = addresses.Value }, cancellation);

        return Outcome<TrustedAddressesSummary>.Success(new TrustedAddressesSummary(addresses.Value, ReportAddress));
    }

    public Task<bool> MaySendToAsync(string address, CancellationToken cancellation) => IsTrustedAsync(address, cancellation);

    // Only a mail from one trusted mailbox whose domain the mailbox's own provider verified (DmarcVerdict.VerifySender:
    // DMARC, or a DKIM signature of that domain) may be acted on; anything else is left untouched by the caller.
    public async Task<InboundTrust> CheckInboundAsync(MimeMessage message, MailboxConnection mailbox, CancellationToken cancellation)
    {
        if (message.From is not [MailboxAddress sender])
            return Refused(message.From.ToString(), "The From header must hold exactly one address.");

        if (!await IsTrustedAsync(sender.Address, cancellation))
            return Refused(sender.Address, $"{sender.Address} isn't a trusted address.");

        var verification = DmarcVerdict.VerifySender(message, mailbox, sender.Domain);

        if (!verification.Verified)
            return Refused(sender.Address, verification.Reason);

        return new InboundTrust(true, sender.Address, $"Trusted sender; {verification.Reason}");
    }

    // Blank lines are skipped; each other entry must be a bare address. Stored lower-cased, each once.
    private static Outcome<List<string>> AddressesOf(SaveTrustedAddressesRequest request)
    {
        var typed = (request.Addresses ?? []).Select(address => address?.Trim() ?? "").Where(address => address.Length > 0).ToList();
        var notAnAddress = typed.FirstOrDefault(address => !MailAddresses.IsBare(address));

        if (notAnAddress is not null)
            return Outcome<List<string>>.Failure(Problem.Invalid($"{notAnAddress} isn't a mail address: one address per line, e.g. name@example.com."));

        var addresses = typed.Select(address => address.ToLowerInvariant()).Distinct().ToList();

        if (addresses.Count > MaxAddresses)
            return Outcome<List<string>>.Failure(Problem.Invalid($"At most {MaxAddresses} trusted addresses; this list has {addresses.Count}."));

        return Outcome<List<string>>.Success(addresses);
    }

    private async Task<bool> IsTrustedAsync(string address, CancellationToken cancellation)
    {
        var listed = await ListAsync(cancellation);

        return IsReportAddress(address) || listed.Contains(address.Trim().ToLowerInvariant());
    }

    private bool IsReportAddress(string address)
    {
        return ReportAddress is not null && string.Equals(address.Trim(), ReportAddress, StringComparison.OrdinalIgnoreCase);
    }

    private static InboundTrust Refused(string sender, string reason) => new(false, sender, reason);
}
