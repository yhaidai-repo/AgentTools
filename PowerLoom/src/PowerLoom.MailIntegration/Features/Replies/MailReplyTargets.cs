using Microsoft.EntityFrameworkCore;
using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.MailIntegration.Features.Replies;

// Who a mail task's reply goes to and from where, read from the task's stored mail. There is no other mailbox to fall back to: a mail
// whose mailbox can't send gets no reply. Nor does a mail sent automatically, or one from that mailbox's own address.
public sealed class MailReplyTargets(PowerLoomDbContext db, MailSettingsStore settings)
{
    public const string CopyGone = "The stored copy of this mail is gone, so there is nobody to reply to.";

    private const string NotFromMail = "This task didn't come from a mail.";
    private const string CantSend = "The mailbox that received this mail can't send: give it an SMTP server in Settings → Mail.";
    private const string NotOneSender = "The mail's From header must hold exactly one address to reply to.";
    private const string SentAutomatically = "This mail was sent automatically or to a list, so it gets no reply: answering it could start a mail loop.";
    private const string OwnAddress = "This mail came from the receiving mailbox's own address, so a reply would come straight back to it.";

    public async Task<Outcome<MailReplyTarget>> TargetAsync(string taskId, CancellationToken cancellation)
    {
        var task = await db.LocalItems.AsNoTracking().Where(item => item.Id == taskId && item.Status != ItemStatus.Deleted).Select(item => new { item.Vault, item.Data }).SingleOrDefaultAsync(cancellation);

        if (task is null)
            return Refused(Problem.NotFound($"There is no task {taskId}."));

        var source = FlowTaskData.MailSourceOf(task.Data);

        if (source is null)
            return Refused(Problem.Conflict(NotFromMail));

        return await TargetOfMailAsync(task.Vault, source, cancellation);
    }

    private async Task<Outcome<MailReplyTarget>> TargetOfMailAsync(string vault, MailTaskSource source, CancellationToken cancellation)
    {
        var mail = await db.MailMessages.AsNoTracking().Where(row => row.Vault == vault && row.MailboxId == source.MailboxId && row.MessageId == source.MessageId).Select(row => new { row.Id, row.Eml }).SingleOrDefaultAsync(cancellation);

        if (mail?.Eml is not { Length: > 0 } eml)
            return Refused(Problem.Conflict(CopyGone));

        using var message = MessageOf(eml);

        var sender = AnswerableSenderOf(message);

        if (!sender.Ok)
            return Refused(sender.Problem);

        var mailbox = (await settings.ReadAsync(vault, cancellation)).Mailboxes.SingleOrDefault(entry => entry.Id == source.MailboxId);

        if (mailbox?.CanSend() != true)
            return Refused(Problem.Conflict(CantSend));

        if (sender.Value.Equals(mailbox.Account, StringComparison.OrdinalIgnoreCase))
            return Refused(Problem.Conflict(OwnAddress));

        return Outcome<MailReplyTarget>.Success(new MailReplyTarget(vault, mail.Id, mailbox, sender.Value, MailTaskText.OneLine(message.Subject ?? ""), message.MessageId));
    }

    // The address that may be answered: the mail's one From address, unless a machine sent the mail.
    private static Outcome<string> AnswerableSenderOf(MimeMessage message)
    {
        if (message.From is not [MailboxAddress sender])
            return Outcome<string>.Failure(Problem.Conflict(NotOneSender));

        if (AutomaticMail.Is(message))
            return Outcome<string>.Failure(Problem.Conflict(SentAutomatically));

        return Outcome<string>.Success(sender.Address.ToLowerInvariant());
    }

    private static MimeMessage MessageOf(byte[] eml)
    {
        using var stream = new MemoryStream(eml);

        return MimeMessage.Load(stream);
    }

    private static Outcome<MailReplyTarget> Refused(Problem problem) => Outcome<MailReplyTarget>.Failure(problem);
}
