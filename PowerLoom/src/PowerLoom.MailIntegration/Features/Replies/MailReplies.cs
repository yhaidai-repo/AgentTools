using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.MailIntegration.Features.Senders;

namespace PowerLoom.MailIntegration.Features.Replies;

// Mails the one reply a mail gets, to its sender. Whoever sends it first claims the mail (MailReplyClaims); a reply that went out, or may
// have, keeps the claim, one that surely didn't gives it back. TrustedSends sends only to a trusted address, so a sender who was removed
// from the list since the mail came gets no reply.
public sealed class MailReplies(MailReplyTargets targets, MailReplyClaims claims, TrustedSends sends, ILogger<MailReplies> logger)
{
    public const int TextMax = 4000;

    private const string ReplyPrefix = "Re:";

    public static Outcome<string> TextOf(string? text)
    {
        var reply = text?.Trim() ?? "";

        if (reply.Length is 0 or > TextMax)
            return Outcome<string>.Failure(Problem.Invalid($"Write the reply: 1 to {TextMax} characters."));

        return Outcome<string>.Success(reply);
    }

    public async Task<Outcome<SentMailReply>> SendAsync(string taskId, string text, string actor, long? runId, CancellationToken cancellation)
    {
        var reply = TextOf(text);

        if (!reply.Ok)
            return Refused(reply.Problem);

        var target = await targets.TargetAsync(taskId, cancellation);

        if (!target.Ok)
            return Refused(target.Problem);

        var taken = await claims.ClaimAsync(target.Value.MailId, cancellation);

        if (taken is not null)
            return Refused(taken);

        // Not the request's token from here on: a caller who leaves mid-send must not leave a sent reply unrecorded.
        var check = await DeliverAsync(target.Value, reply.Value);

        await SettleClaimAsync(target.Value.MailId, taskId, actor, check);
        logger.LogInformation("reply to the mail of task {TaskId} by {Actor} (run {RunId}): sent {Sent}, may have been sent {MayHaveBeenSent}", taskId, actor, runId, check.Ok, check.MayHaveBeenSent);

        return Outcome<SentMailReply>.Success(AnswerOf(check));
    }

    private async Task<MailServerCheck> DeliverAsync(MailReplyTarget target, string text)
    {
        var sent = await sends.SendAsync(target.Mailbox, ReplyOf(target, text), CancellationToken.None);

        return sent.Ok ? sent.Value : new MailServerCheck(false, sent.Problem.Detail);
    }

    private static OutgoingMail ReplyOf(MailReplyTarget target, string text)
    {
        var headers = new Dictionary<string, string> { [AutomaticMail.AutoSubmittedHeader] = AutomaticMail.AutoReplied };

        return new OutgoingMail(target.To, SubjectOf(target.Subject), text, [], headers) { InReplyTo = target.InReplyTo };
    }

    private static string SubjectOf(string subject)
    {
        return subject.StartsWith(ReplyPrefix, StringComparison.OrdinalIgnoreCase) ? subject : $"{ReplyPrefix} {subject}";
    }

    // A mail that may have arrived keeps its claim, so it can't go out twice.
    private Task SettleClaimAsync(long mailId, string taskId, string actor, MailServerCheck check)
    {
        if (check.Ok)
            return claims.RecordSentAsync(mailId, taskId, actor);

        return check.MayHaveBeenSent ? Task.CompletedTask : claims.ReleaseAsync(mailId);
    }

    private static SentMailReply AnswerOf(MailServerCheck check)
    {
        var detail = check.MayHaveBeenSent ? $"The send didn't finish and may have gone out: {check.Detail}" : check.Detail;

        return new SentMailReply(check.Ok, detail);
    }

    private static Outcome<SentMailReply> Refused(Problem problem) => Outcome<SentMailReply>.Failure(problem);
}
