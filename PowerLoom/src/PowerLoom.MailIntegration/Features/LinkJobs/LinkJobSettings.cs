using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.LinkJobs.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.LinkJobs;

// Configuration → Sync → Mail sync (its PBIs part, with Azure DevOps): the mailbox the vault's link job reads and the subjects it looks for.
public sealed class LinkJobSettings(MailSettingsStore settings)
{
    public async Task<LinkJobSummary> SummaryAsync(string vault, CancellationToken cancellation)
    {
        var current = await settings.ReadAsync(vault, cancellation);

        return SummaryOf(current.LinkJob!);
    }

    public Task<Outcome<LinkJobSummary>> SaveAsync(string vault, SaveLinkJobRequest request, CancellationToken cancellation)
    {
        return settings.UpdateAsync(vault, all => Save(all, vault, request), cancellation);
    }

    private static (Outcome<LinkJobSummary>, bool) Save(MailSettings all, string vault, SaveLinkJobRequest request)
    {
        if (request.MailboxId is not null && all.Mailboxes.All(mailbox => mailbox.Id != request.MailboxId))
            return (Outcome<LinkJobSummary>.Failure(Problem.Invalid($"Mailbox {request.MailboxId} isn't connected to {vault}.")), false);

        all.LinkJob = new LinkJob { MailboxId = request.MailboxId, Subjects = CleanSubjects(request.Subjects ?? []) };

        return (Outcome<LinkJobSummary>.Success(SummaryOf(all.LinkJob)), true);
    }

    private static List<string> CleanSubjects(IEnumerable<string> subjects)
    {
        return subjects.Select(subject => subject.Trim()).Where(subject => subject.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static LinkJobSummary SummaryOf(LinkJob job) => new(job.MailboxId, job.Subjects);
}
