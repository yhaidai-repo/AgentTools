using Microsoft.Extensions.Options;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Inbox;

// The daily cap on accepted reports from one sender.
public sealed class ReportSenderCap(ReceivedReportRecords records, IOptions<ReportReceivingOptions> options, TimeProvider clock)
{
    // Why no further report of the sender is taken today; null while there is room. The reason goes onto the refused task, which
    // agents read, so it never names the sender.
    public async Task<string?> ProblemAsync(string sender, CancellationToken cancellation)
    {
        var cap = options.Value.MaxReceivedPerSenderPerDay;
        var acceptedToday = await records.CountAcceptedAsync(sender, clock.GetUtcNow().UtcDateTime.Date, cancellation);

        return acceptedToday < cap ? null : $"This sender already sent {acceptedToday} reports today (UTC): at most {cap} are taken from one sender.";
    }
}
