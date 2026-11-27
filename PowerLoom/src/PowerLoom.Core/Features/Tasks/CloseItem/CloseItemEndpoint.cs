using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Schedule;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Infrastructure.Http;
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
// proposal saves the schedule with the close (ScheduleProposalAnswers).
public static class CloseItemEndpoint
{
    public const string Closable = "closable";

    private const string Actor = "human";

    [WolverinePost("/api/items/{id}/close")]
    public static async Task<Results<Ok<ClosedItem>, ProblemHttpResult>> Post(string id, CloseRequest request, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, FactProposalAnswers factAnswers, ScheduleProposalAnswers scheduleAnswers, [FromHeader(Name = FactProposalGuard.ActorHeader)] string? actor, CancellationToken cancellation)
    {
        var closeRequest = new CloseItemRequest(id, request.AdoId, request.Decision, string.IsNullOrWhiteSpace(request.Resolution) ? null : request.Resolution.Trim(), request.HasAttachment, request.Answers);
        var found = await ItemClosing.FindClosableAsync(db, closeRequest, cancellation);

        if (!found.Ok)
            return found.Problem!.ToProblemResult();

        var refused = FactProposalGuard.ProblemOf(found.Value!, actor) ?? PermissionApprovalGuard.ProblemOf(found.Value!, actor);

        if (refused is not null)
            return refused.ToProblemResult();

        if (request.DryRun)
            return TypedResults.Ok(new ClosedItem(id, Closable));

        var closed = await factAnswers.CloseAsync(found.Value!, closeRequest, () => scheduleAnswers.CloseAsync(found.Value!, closeRequest, () => ItemClosing.CloseHeldAsync(db, found.Value!, closeRequest, cancellation), cancellation), cancellation);

        if (!closed.Ok)
            return closed.Problem.ToProblemResult();

        var status = closed.Value;

        await AccessAnchors.AfterCloseAsync(db, found.Value!, status, cancellation);
        await PbiChanges.PublishItemAsync(db, bus, request.AdoId, id, Actor, cancellation);
        await flows.AdvanceForTaskAsync(found.Value!, cancellation);

        return TypedResults.Ok(new ClosedItem(id, new KebabCaseNameTranslator().TranslateMemberName(status.ToString())));
    }
}
