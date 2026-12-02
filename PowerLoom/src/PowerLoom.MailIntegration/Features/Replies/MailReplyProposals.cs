using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.MailIntegration.Features.Replies;

// Asks the user to edit and send a reply (a run whose approval is ask): one open proposal per mail task, which the run doesn't wait for.
// A mail that got its reply gets no proposal. A problem report sent as several mails gets one (user decision 2026-12-02): a run of another
// of its mails adds its draft to the report's open proposal, and that one reply answers all of them. The proposal is the person's task in
// the run's flow execution, so the execution shows it and waits for it.
public sealed class MailReplyProposals(PowerLoomDbContext db, MailReplyTargets targets, MailReplyClaims claims)
{
    public async Task<Outcome<ProposedMailReply>> ProposeAsync(MailReplyRequest request, string actor, CancellationToken cancellation)
    {
        var draft = MailReplies.TextOf(request.Text);

        if (!draft.Ok)
            return Refused(draft.Problem);

        var target = await targets.TargetAsync(request.TaskId, cancellation);

        if (!target.Ok)
            return Refused(target.Problem);

        return await AskAsync(request with { Text = draft.Value }, actor, target.Value, cancellation);
    }

    // In one transaction under the mail task's turn, so two proposals can't both stay open. An answer in progress holds its proposal's row:
    // this waits for it, and only then looks whether the mail was answered.
    private async Task<Outcome<ProposedMailReply>> AskAsync(MailReplyRequest request, string actor, MailReplyTarget target, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var report = MailReplyProposalItem.ReportOf(target);

        await TakeTurnAsync(report ?? request.TaskId, cancellation);

        var open = await OpenProposalsAsync(request.TaskId, target.Vault, report, cancellation);
        var answered = await claims.ProblemAsync(target.MailId, cancellation);

        if (answered is not null)
            return Refused(answered);

        var itemId = report is null ? await ReplaceAsync(open, request, target, actor, cancellation) : await CombineAsync(open, request, target, report, actor, cancellation);

        await transaction.CommitAsync(cancellation);

        return Outcome<ProposedMailReply>.Success(new ProposedMailReply(itemId));
    }

    // Per report, or per task for any other mail.
    private Task TakeTurnAsync(string subject, CancellationToken cancellation)
    {
        var turn = $"mail-reply-proposal:{subject}";

        return db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({turn}, 0))", cancellation);
    }

    private Task<List<LocalItem>> OpenProposalsAsync(string taskId, string vault, string? report, CancellationToken cancellation)
    {
        var open = report is null ? MailReplyProposalItem.LockOpenOf(db, taskId) : MailReplyProposalItem.LockOpenOfReport(db, vault, report, taskId);

        return open.ToListAsync(cancellation);
    }

    // A new proposal in place of the task's open one.
    private async Task<string> ReplaceAsync(List<LocalItem> open, MailReplyRequest request, MailReplyTarget target, string actor, CancellationToken cancellation)
    {
        await CancelAsync(open, actor, request.RunId, cancellation);

        return await CreateAsync(request, target, new MailReplyProposalMarker(request.TaskId), cancellation);
    }

    // The run's draft joins the report's open proposal in place of its task's earlier draft; the report's first proposal is created with it.
    private async Task<string> CombineAsync(List<LocalItem> open, MailReplyRequest request, MailReplyTarget target, string report, string actor, CancellationToken cancellation)
    {
        var part = new MailReplyPart(request.TaskId, target.MailId, request.Text);

        if (open.Count == 0)
            return await CreateAsync(request, target, new MailReplyProposalMarker(request.TaskId, report, [part]), cancellation);

        var proposal = open[0];

        await CancelAsync(open.Skip(1).ToList(), actor, request.RunId, cancellation);
        AddPart(proposal, part, target, report);
        await db.SaveChangesAsync(cancellation);

        return proposal.Id;
    }

    // The reply answers the first part's mail through that part's task; the other parts' mails are answered with it.
    private static void AddPart(LocalItem proposal, MailReplyPart part, MailReplyTarget target, string report)
    {
        var parts = MailReplyProposalItem.WithPart(MailReplyProposalItem.PartsOf(proposal), part);
        var marker = new MailReplyProposalMarker(parts[0].TaskId, report, parts);

        proposal.Body = MailReplyProposalItem.BodyOf(target, parts.Select(each => each.TaskId).ToList());
        proposal.Data = MailReplyProposalItem.WithParts(proposal.Data!, marker);
        proposal.UpdatedAt = DateTime.UtcNow;
    }

    private async Task CancelAsync(List<LocalItem> open, string actor, long? runId, CancellationToken cancellation)
    {
        foreach (var item in open)
        {
            await ItemStatusChange.SetAsync(db, item, ItemStatus.Cancelled, actor, runId, cancellation);
        }
    }

    private async Task<string> CreateAsync(MailReplyRequest request, MailReplyTarget target, MailReplyProposalMarker marker, CancellationToken cancellation)
    {
        var title = $"Send a reply to \"{target.Subject}\"?";
        var body = MailReplyProposalItem.BodyOf(target, [request.TaskId]);
        var place = await ItemRunLink.PlaceOfAsync(db, request.RunId, cancellation);
        var data = ItemRunLink.WithFlowMarkers(MailReplyProposalItem.DataOf(marker, request.Text), place);

        return await HumanTasks.CreateAsync(db, new NewHumanTask(null, title, body, request.RunId, data, target.Vault, place.ParentId, place.FlowExecutionId), cancellation);
    }

    private static Outcome<ProposedMailReply> Refused(Problem problem) => Outcome<ProposedMailReply>.Failure(problem);
}
