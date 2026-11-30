using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Tasks.CloseItem;
using PowerLoom.Persistence.Entities;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// The two refusals around a permission question (a flow's worker, a user action's call): who may close its question, and what a run's outputs may write as one.
public sealed class WorkerApprovalGuardTests
{
    private const string Question = """{"workerApproval":{"executionId":"FX-1","nodeId":"lead","workerId":"reviewer"}}""";
    private const string AnsweredQuestion = """{"workerApproval":{"executionId":"FX-1","nodeId":"lead","workerId":"reviewer"},"answer":{"values":{"decision":"Approve"},"by":"human"}}""";

    [Fact]
    public void A_user_actions_approval_is_guarded_like_a_workers()
    {
        const string approval = """{"actionApproval":{"action":"publish","vault":"work","inputHash":"abc","requester":"chat:claude-code"}}""";

        Assert.Equal(403, PermissionApprovalGuard.ProblemOf(ItemWith(approval), "chat:claude-code")?.Status);
        Assert.Null(PermissionApprovalGuard.ProblemOf(ItemWith(approval), FactProposalGuard.Person));
        Assert.Null(AnsweredPermissionApprovals.ProblemOf([Spec(approval)]));
        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(approval, "answered")]));
    }

    [Fact]
    public void A_workers_hand_off_to_the_next_node_is_guarded_like_a_permission_and_a_run_writes_it_open_and_unanswered()
    {
        const string hold = """{"workerHandOff":{"executionId":"FX-1","fromTaskId":"XT-1-001","fromNodeId":"plan","toNodeId":"build","toAgent":"builder","toKind":"implement","runId":7,"item":{}}}""";

        Assert.Equal(403, PermissionApprovalGuard.ProblemOf(ItemWith(hold), "chat:claude-code")?.Status);
        Assert.Null(PermissionApprovalGuard.ProblemOf(ItemWith(hold), FactProposalGuard.Person));
        Assert.Null(AnsweredPermissionApprovals.ProblemOf([Spec(hold)]));
        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(hold, "answered")]));
        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(hold) with { AutoAnswer = new ItemAutoAnswer("Auto", Json("""{"answer":{"by":"auto"}}""")) }]));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("chat:claude")]
    [InlineData("agent")]
    public void Only_a_person_closes_a_worker_approval(string? actor)
    {
        var refused = PermissionApprovalGuard.ProblemOf(ItemWith(Question), actor);

        Assert.Equal(403, refused?.Status);
    }

    [Fact]
    public void A_person_closes_a_worker_approval_and_any_caller_another_item()
    {
        Assert.Null(PermissionApprovalGuard.ProblemOf(ItemWith(Question), FactProposalGuard.Person));
        Assert.Null(PermissionApprovalGuard.ProblemOf(ItemWith("""{"why":"A choice","workerApproval":null}"""), "chat:claude"));
        Assert.Null(PermissionApprovalGuard.ProblemOf(ItemWith(null), null));
    }

    [Fact]
    public void A_run_writes_the_question_open_and_unanswered()
    {
        Assert.Null(AnsweredPermissionApprovals.ProblemOf([Spec(Question)]));
        Assert.Null(AnsweredPermissionApprovals.ProblemOf([Spec("""{"answer":{"by":"auto"}}""", "answered")]));
    }

    [Fact]
    public void A_run_cannot_write_an_approval_that_is_answered_closed_or_answered_on_auto()
    {
        var auto = new ItemAutoAnswer("Auto", Json("""{"answer":{"by":"auto"}}"""));

        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(AnsweredQuestion)]));
        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(Question, "answered")]));
        Assert.NotNull(AnsweredPermissionApprovals.ProblemOf([Spec(Question) with { AutoAnswer = auto }]));
    }

    private static LocalItem ItemWith(string? data) => new() { Id = "Q-1-001", Data = data };

    private static ItemSpec Spec(string data, string status = "open") =>
        new(null, "Q", 1, "question", null, "XT-1-001", "Approve Reviewer", status, "human", "May it?", Json(data), true, true, false, null, null, null, null, null);

    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;
}
