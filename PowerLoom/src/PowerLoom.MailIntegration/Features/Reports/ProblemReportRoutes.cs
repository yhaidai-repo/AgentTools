using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Reports;

// A report goes only to the report address from .env, from the default send mailbox: neither is the caller's choice.
public sealed class ProblemReportRoutes(IOptions<ReportAddressOptions> reportAddress, TrustedAddresses trusted, MailSenders senders)
{
    private const string NoReportAddress = "No report address is set: add PROBLEM_REPORT_ADDRESS to .env and restart PowerLoom.";

    public async Task<Outcome<ProblemReportRoute>> CurrentAsync(CancellationToken cancellation)
    {
        var address = reportAddress.Value;

        if (!address.IsConfigured || !await trusted.MaySendToAsync(address.Address, cancellation))
            return Refused(NoReportAddress);

        var mailbox = await senders.DefaultMailboxAsync(cancellation);

        return mailbox.Ok ? Outcome<ProblemReportRoute>.Success(new ProblemReportRoute(address.Address, mailbox.Value)) : Refused(mailbox.Problem);
    }

    private static Outcome<ProblemReportRoute> Refused(string detail) => Refused(Problem.Conflict(detail));

    private static Outcome<ProblemReportRoute> Refused(Problem problem) => Outcome<ProblemReportRoute>.Failure(problem);
}
