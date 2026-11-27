using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Features.Senders;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Mails the author's reply to a report's sender, from the default send mailbox and under the report mail's thread. TrustedSends sends
// only to a trusted address, so a sender who was removed from the list since gets no reply.
public sealed class ReportReplies(MailSenders senders, TrustedSends sends)
{
    // Why the reply didn't go out; null once it is sent.
    public async Task<string?> SendAsync(ReportToApprove report, string text, CancellationToken cancellation)
    {
        var mailbox = await senders.DefaultMailboxAsync(cancellation);

        if (!mailbox.Ok)
            return $"No reply was sent: {mailbox.Problem.Detail}";

        var sent = await sends.SendAsync(mailbox.Value, ReplyOf(report, text), cancellation);

        if (!sent.Ok)
            return $"No reply was sent: {sent.Problem.Detail}";

        return sent.Value.Ok ? null : sent.Value.Detail;
    }

    private static OutgoingMail ReplyOf(ReportToApprove report, string text)
    {
        // A mail that came without a Message-Id is stored under a made-up key: there is nothing to thread under.
        var hasMessageId = !report.MessageId.StartsWith(ReceivedReportRecords.NoMessageIdPrefix, StringComparison.Ordinal);

        return new OutgoingMail(report.Sender, $"Re: {report.Subject.ReplaceLineEndings(" ")}", text) { InReplyTo = hasMessageId ? report.MessageId : null };
    }
}
