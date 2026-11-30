using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Flows;

// The bounds on what an Auto orchestrated flow's Coordinator does in a person's place, counted from its entry task's decision log, and what
// it never acts on; no database.
public sealed class CoordinatorCapsTests
{
    private static readonly DateTime At = new(2026, 11, 26, 9, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Answers_to_one_task_are_capped_and_the_cap_ends_that_task_but_not_the_others()
    {
        var record = RecordOf(Enumerable.Range(1, CoordinatorCaps.MaxAnswersPerRaisingTask).Select(number => Resolved($"Q-1-00{number}", CoordinatorActions.Answer, "XT-1-002")));

        var refused = CoordinatorCaps.ProblemOf(record, CoordinatorActions.Answer, "XT-1-002");

        Assert.Equal(409, refused!.Status);
        Assert.Contains("keeps asking", refused.Detail);
        Assert.True(CoordinatorCaps.EndsTheRaisingTask(record, CoordinatorActions.Answer, "XT-1-002"));
        Assert.Null(CoordinatorCaps.ProblemOf(record, CoordinatorActions.Answer, "XT-1-003"));
        Assert.Null(CoordinatorCaps.ProblemOf(record, CoordinatorActions.Dismiss, "XT-1-002"));
        Assert.False(CoordinatorCaps.EndsTheRaisingTask(record, CoordinatorActions.Dismiss, "XT-1-002"));
    }

    [Fact]
    public void Re_runs_of_one_task_are_capped_and_another_task_may_still_be_re_run()
    {
        var record = RecordOf(Enumerable.Range(1, CoordinatorCaps.MaxRerunsPerTask).Select(_ => Resolved("XT-1-002", CoordinatorActions.Rerun, "XT-1-002")));

        Assert.Contains("continued XT-1-002 3 times", CoordinatorCaps.ProblemOf(record, CoordinatorActions.Rerun, "XT-1-002")!.Detail);
        Assert.Null(CoordinatorCaps.ProblemOf(record, CoordinatorActions.Rerun, "XT-1-003"));
    }

    [Fact]
    public void Answers_and_dismissals_of_one_execution_are_capped_whoever_raised_them_and_re_runs_do_not_count()
    {
        var resolved = Enumerable.Range(1, CoordinatorCaps.MaxResolutionsPerExecution).Select(number => Resolved($"Q-1-{number:000}", CoordinatorActions.Dismiss, $"XT-1-{number:000}"));
        var record = RecordOf(resolved.Concat([Resolved("XT-1-900", CoordinatorActions.Rerun, "XT-1-900")]));
        var below = RecordOf(resolved.Skip(1).Concat([Resolved("XT-1-900", CoordinatorActions.Rerun, "XT-1-900")]));

        Assert.Contains("20 items in this flow execution", CoordinatorCaps.ProblemOf(record, CoordinatorActions.Answer, "XT-1-999")!.Detail);
        Assert.Null(CoordinatorCaps.ProblemOf(below, CoordinatorActions.Answer, "XT-1-999"));
        Assert.Null(CoordinatorCaps.ProblemOf(record, CoordinatorActions.Rerun, "XT-1-999"));
    }

    [Fact]
    public void What_the_Coordinator_resolved_does_not_fill_the_decision_log_of_forty()
    {
        var full = RecordOf(Enumerable.Range(1, CoordinationRules.MaxDecisions).Select(number => new CoordinationDecision($"Decision {number}", "Why", false, 1, At)));

        var resolved = CoordinationRules.WithDecision(full, Resolved("Q-1-001", CoordinatorActions.Answer, "XT-1-002"));
        var ownDecision = CoordinationRules.WithDecision(resolved.Value!, new CoordinationDecision("One more", "Why", false, 1, At));

        Assert.Equal(41, resolved.Value!.Decisions.Count);
        Assert.Equal(409, ownDecision.Problem!.Status);
    }

    [Theory]
    [InlineData("""{"fact":{"kind":"fact"}}""", "only the user accepts knowledge")]
    [InlineData("""{"workerApproval":{"executionId":"FX-1","nodeId":"lead","workerId":"reviewer"}}""", "only a person answers it")]
    [InlineData("""{"actionApproval":{"action":"publish","vault":"work","inputHash":"abc","requester":"agent:planning"}}""", "a call of an action that needs it")]
    [InlineData("""{"accessRequest":{"kind":"sql","resource":"Orders DB"}}""", "access or a credential")]
    [InlineData("""{"url":"https://example.test/spec.pdf"}""", "a document only a person can attach")]
    [InlineData("""{"form":{"fields":[{"id":"baseBranch","label":"Base","kind":"text","required":true,"default":"release/26-7"}]}}""", "which branch a hot-fix is built from")]
    [InlineData("""{"options":["Largest limit","Smallest limit"],"recommended":"Largest limit","userDecides":true}""", "a choice only the user makes")]
    public void What_no_agent_can_act_on_stays_for_a_person(string data, string reason)
    {
        Assert.Contains(reason, CoordinatorPersonOnly.ReasonOf(ItemWith(data)));
    }

    [Theory]
    [InlineData("""{"accessRequest":{"kind":"localStack","resource":"build of unpushed api@aaaaaaaaaaaa"}}""")]
    [InlineData("""{"options":["7 days","30 days"]}""")]
    [InlineData(null)]
    public void A_question_a_task_for_a_person_and_the_approval_of_an_unpushed_build_are_the_Coordinators_to_resolve(string? data)
    {
        Assert.Null(CoordinatorPersonOnly.ReasonOf(ItemWith(data)));
    }

    private static CoordinationRecord RecordOf(IEnumerable<CoordinationDecision> decisions) => CoordinationRecord.Empty with { Decisions = decisions.ToList() };

    private static CoordinationDecision Resolved(string itemId, string action, string raisedBy) => new($"{action} {itemId}", "Why", true, 7, At, new CoordinatorAction(itemId, action, raisedBy));

    private static LocalItem ItemWith(string? data) => new() { Id = "HT-1-001", Kind = "human", Assignee = "human", Data = data };
}
