using System.Text.Json;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Tasks.CloseItem;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Flows;

// The two refusals around a flow's worker approval: who may close its question, and what a run's outputs may write as one.
public sealed class WorkerApprovalGuardTests
{
    private const string Question = """{"workerApproval":{"executionId":"FX-1","nodeId":"lead","workerId":"reviewer"}}""";
    private const string AnsweredQuestion = """{"workerApproval":{"executionId":"FX-1","nodeId":"lead","workerId":"reviewer"},"answer":{"values":{"decision":"Approve"},"by":"human"}}""";

    [Theory]
    [InlineData(null)]
    [InlineData("chat:claude")]
    [InlineData("agent")]
    public void Only_a_person_closes_a_worker_approval(string? actor)
    {
        var refused = WorkerApprovalGuard.ProblemOf(ItemWith(Question), actor);

        Assert.Equal(403, refused?.Status);
    }

    [Fact]
    public void A_person_closes_a_worker_approval_and_any_caller_another_item()
    {
        Assert.Null(WorkerApprovalGuard.ProblemOf(ItemWith(Question), FactProposalGuard.Person));
        Assert.Null(WorkerApprovalGuard.ProblemOf(ItemWith("""{"why":"A choice","workerApproval":null}"""), "chat:claude"));
        Assert.Null(WorkerApprovalGuard.ProblemOf(ItemWith(null), null));
    }

    [Fact]
    public void A_run_writes_the_question_open_and_unanswered()
    {
        Assert.Null(AnsweredWorkerApprovals.ProblemOf([Spec(Question)]));
        Assert.Null(AnsweredWorkerApprovals.ProblemOf([Spec("""{"answer":{"by":"auto"}}""", "answered")]));
    }

    [Fact]
    public void A_run_cannot_write_an_approval_that_is_answered_closed_or_answered_on_auto()
    {
        var auto = new ItemAutoAnswer("Auto", Json("""{"answer":{"by":"auto"}}"""));

        Assert.NotNull(AnsweredWorkerApprovals.ProblemOf([Spec(AnsweredQuestion)]));
        Assert.NotNull(AnsweredWorkerApprovals.ProblemOf([Spec(Question, "answered")]));
        Assert.NotNull(AnsweredWorkerApprovals.ProblemOf([Spec(Question) with { AutoAnswer = auto }]));
    }

    private static LocalItem ItemWith(string? data) => new() { Id = "Q-1-001", Data = data };

    private static ItemSpec Spec(string data, string status = "open") =>
        new(null, "Q", 1, "question", null, "XT-1-001", "Approve Reviewer", status, "human", "May it?", Json(data), true, true, false, null, null, null, null, null);

    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;
}
