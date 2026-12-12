using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.WorkerHandOffs;
using PowerLoom.Features.Schedule;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.ServiceToken;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.CloseItem;

// Answer / dismiss a question or finding, finish / cancel a human task, cancel an open or blocked agent task. The PBI's
// status follows and its notes are rendered (PbiChanged). The web stores the answer's uploads between a dry run and the
// close. A finished access request reopens the agent tasks anchored to it (user decision 2026-10-13). An item of a flow
// execution advances the execution (a cancelled node task fails it; PowerLoom Flow phase 2). Accepting a fact proposal
// writes the fact first, once (FactProposalAnswers): a write that fails leaves the question open. Applying a schedule
// proposal saves the schedule with the close (ScheduleProposalAnswers). A module's own proposal (IProposalAnswer) is
// answered by a person only.
public static class CloseItemEndpoint
{
    public const string Closable = "closable";

    private const string Actor = "human";

    [WolverinePost("/api/items/{id}/close")]
    public static async Task<Results<Ok<ClosedItem>, ProblemHttpResult>> Post(string id, CloseRequest request, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, FactProposalAnswers factAnswers, ScheduleProposalAnswers scheduleAnswers, IEnumerable<IProposalAnswer> proposalAnswers, PersonActors personActors, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? claimedActor, [FromHeader(Name = PersonActors.TokenHeader)] string? personToken, CancellationToken cancellation)
    {
        var closeRequest = new CloseItemRequest(id, request.AdoId, request.Decision, string.IsNullOrWhiteSpace(request.Resolution) ? null : request.Resolution.Trim(), request.HasAttachment, request.Answers);
        var found = await ItemClosing.FindClosableAsync(db, closeRequest, cancellation);

        if (!found.Ok)
            return found.Problem!.ToProblemResult();

        var actor = personActors.Resolve(claimedActor, personToken);
        var proposal = proposalAnswers.FirstOrDefault(answer => answer.IsFor(found.Value!));
        var refused = FactProposalGuard.ProblemOf(found.Value!, actor) ?? PermissionApprovalGuard.ProblemOf(found.Value!, actor) ?? ProposalAnswerGuard.ProblemOf(found.Value!, proposal, actor);

        if (refused is not null)
            return refused.ToProblemResult();

        if (request.DryRun)
            return TypedResults.Ok(new ClosedItem(id, Closable));

        // A module's answer may have acted (a mail sent) by the time it closes, so a caller who leaves doesn't stop that close.
        var closing = proposal is null ? cancellation : CancellationToken.None;
        Func<Task<Outcome<ItemStatus>>> held = () => HandOffStarts.CloseAndStartAsync(db, found.Value!, () => ItemClosing.CloseHeldAsync(db, found.Value!, closeRequest, closing), closing);
        var answered = proposal is null ? held : () => proposal.CloseAsync(found.Value!, closeRequest, held, cancellation);
        var closed = await factAnswers.CloseAsync(found.Value!, closeRequest, () => scheduleAnswers.CloseAsync(found.Value!, closeRequest, answered, cancellation), cancellation);

        if (!closed.Ok)
            return closed.Problem.ToProblemResult();

        var status = closed.Value;

        await AccessAnchors.AfterCloseAsync(db, found.Value!, status, cancellation);
        await PbiChanges.PublishItemAsync(db, bus, request.AdoId, id, Actor, cancellation);
        await flows.AdvanceForTaskAsync(found.Value!, cancellation);
        await SatisfiedTasks.AfterItemClosedAsync(db, bus, flows, found.Value!, cancellation);

        return TypedResults.Ok(new ClosedItem(id, new KebabCaseNameTranslator().TranslateMemberName(status.ToString())));
    }
}
