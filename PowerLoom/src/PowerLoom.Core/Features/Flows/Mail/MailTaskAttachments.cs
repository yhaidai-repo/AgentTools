using Microsoft.EntityFrameworkCore;
using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows.Mail;

// The files of a New mail task (plan AD): the mail as `.eml` and its attachments, read from the copy the mail sync stored with the
// event (`mail_message.eml`), so starting the flow makes no call to the mailbox. A file PowerLoom can't store (empty, or over the
// size limit) is left out and named in `Skipped`; any other type is stored as bytes, with no text if it is not text.
public sealed class MailTaskAttachments(PowerLoomDbContext db)
{
    private const int NameMax = 60;

    public async Task<MailTaskFiles> ReadAsync(string vault, SyncTriggerMail mail, CancellationToken cancellation)
    {
        var eml = await db.MailMessages.AsNoTracking().Where(row => row.Vault == vault && row.MailboxId == mail.MailboxId && row.MessageId == mail.MessageId).Select(row => row.Eml).SingleOrDefaultAsync(cancellation);

        if (eml is not { Length: > 0 })
            return new MailTaskFiles([], ["the stored copy of the mail is gone"]);

        var candidates = CandidatesOf(eml, mail.Subject);
        var checks = candidates.Select(file => (File: file, Text: AttachmentText.Extract(file))).ToList();

        return new MailTaskFiles(checks.Where(check => check.Text.Ok).Select(check => check.File).ToList(), checks.Where(check => !check.Text.Ok).Select(check => check.Text.Problem!.Detail).ToList(), eml);
    }

    // After the task exists. Every file was checked in ReadAsync, so a store can't refuse it.
    public async Task AttachAsync(string taskId, MailTaskFiles files, CancellationToken cancellation)
    {
        foreach (var file in files.Files)
            await AttachmentStore.StoreAsync(db, [file], new AttachmentTarget(null, taskId, null), cancellation);
    }

    private static List<UploadedFile> CandidatesOf(byte[] eml, string subject)
    {
        using var stream = new MemoryStream(eml);

        var message = MimeMessage.Load(stream);
        var files = new List<UploadedFile> { new(MailFileName.Eml(subject), "message/rfc822", eml) };

        files.AddRange(message.Attachments.Select((part, index) => AttachmentFile(part, index + 1)));

        return files;
    }

    private static UploadedFile AttachmentFile(MimeEntity part, int number)
    {
        using var content = new MemoryStream();

        if (part is MessagePart attached)
        {
            attached.Message?.WriteTo(content);
        }
        else
        {
            ((MimePart)part).Content?.DecodeTo(content);
        }

        var name = part is MimePart { FileName: { Length: > 0 } fileName } ? BacklogTree.SafeName(fileName, NameMax) : $"attachment-{number}{(part is MessagePart ? ".eml" : "")}";

        return new UploadedFile(name, part.ContentType.MimeType, content.ToArray());
    }
}
