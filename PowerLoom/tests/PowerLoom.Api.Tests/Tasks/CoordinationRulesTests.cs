using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Tasks;

// What a task may keep of its coordination (its checklist and decisions), and how it sits in the task's data; no database.
public sealed class CoordinationRulesTests
{
    private static readonly DateTime At = new(2026, 11, 26, 9, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Decisions_are_added_oldest_first_and_a_full_log_refuses_the_next_without_dropping_one()
    {
        var full = Enumerable.Range(1, CoordinationRules.MaxDecisions)
            .Aggregate(CoordinationRecord.Empty, (record, number) => CoordinationRules.WithDecision(record, Decision($"Decision {number}")).Value!);

        var refused = CoordinationRules.WithDecision(full, Decision("One more"));

        Assert.Equal("Decision 1", full.Decisions[0].What);
        Assert.Equal(40, full.Decisions.Count);
        Assert.Equal(409, refused.Problem!.Status);
        Assert.Contains("40 decisions", refused.Problem.Detail);
    }

    [Theory]
    [InlineData(301, 1, "what")]
    [InlineData(1, 601, "why")]
    [InlineData(0, 1, "what")]
    [InlineData(1, 0, "why")]
    public void A_decision_with_an_empty_or_too_long_text_is_refused_naming_the_field(int whatLength, int whyLength, string field)
    {
        var decision = new CoordinationDecision(new string('x', whatLength), new string('y', whyLength), false, 1, At);

        var refused = CoordinationRules.WithDecision(CoordinationRecord.Empty, decision);

        Assert.StartsWith($"{field}:", refused.Problem!.Detail);
    }

    [Fact]
    public void A_checklist_replaces_the_saved_one_and_keeps_the_decisions()
    {
        var decided = CoordinationRules.WithDecision(CoordinationRecord.Empty, Decision("Plan first")).Value!;
        var planned = CoordinationRules.WithPlan(decided, Plan(new CoordinationPlanItem("Check", "pending"))).Value!;

        var replaced = CoordinationRules.WithPlan(planned, Plan(new CoordinationPlanItem("Build", "done"))).Value!;

        Assert.Equal(["Build"], replaced.Plan!.Items.Select(item => item.Item));
        Assert.Single(replaced.Decisions);
    }

    [Fact]
    public void A_checklist_is_refused_over_its_caps_or_with_a_state_it_does_not_have()
    {
        var most = Enumerable.Range(1, CoordinationRules.MaxPlanItems).Select(number => new CoordinationPlanItem($"Item {number}", "blocked")).ToArray();
        CoordinationPlan[] refused =
        [
            Plan([.. most, new CoordinationPlanItem("One more", "pending")]),
            Plan(new CoordinationPlanItem(new string('x', CoordinationRules.MaxPlanItemLength + 1), "pending")),
            Plan(new CoordinationPlanItem(" ", "pending")),
            Plan(new CoordinationPlanItem("Check", "later")),
        ];

        Assert.True(CoordinationRules.WithPlan(CoordinationRecord.Empty, Plan(most)).Ok);
        Assert.All(refused, plan => Assert.Equal(400, CoordinationRules.WithPlan(CoordinationRecord.Empty, plan).Problem!.Status));
    }

    [Fact]
    public void The_record_is_kept_under_its_own_key_with_a_new_revision_and_the_rest_of_the_data_stays()
    {
        var record = CoordinationRules.WithDecision(CoordinationRecord.Empty, Decision("Plan first")).Value!;

        var once = CoordinationData.With("""{"dependsOn":["Q-1"]}""", record);
        var twice = CoordinationData.With(once, CoordinationData.Of(once));

        Assert.Equal(["Q-1"], ItemData.StringsOf(twice, "dependsOn"));
        Assert.Equal(2, CoordinationData.Of(twice).Revision);
        Assert.Equal("Plan first", CoordinationData.Of(twice).Decisions.Single().What);
        Assert.Contains("\"coordination\":{\"revision\":1,\"plan\":null,\"decisions\":[{\"what\":\"Plan first\"", once);
        Assert.Empty(CoordinationData.Of(null).Decisions);
    }

    [Fact]
    public void A_claim_by_a_flow_execution_drops_the_record_an_earlier_one_left()
    {
        var execution = new FlowExecution { Id = "FX-2" };
        var startOver = new FlowExecution { Id = "FX-3", StartedOverFrom = "FX-2" };

        Assert.Contains(ItemData.CoordinationKey, FlowTaskData.KeysDroppedByClaim(execution));
        Assert.Contains(ItemData.CoordinationKey, FlowTaskData.KeysDroppedByClaim(startOver));
    }

    private static CoordinationDecision Decision(string what) => new(what, "Because.", false, 1, At);

    private static CoordinationPlan Plan(params CoordinationPlanItem[] items) => new([.. items], 1, At);
}
