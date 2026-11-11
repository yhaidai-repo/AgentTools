using System.Text.Json;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// Loops (PowerLoom Flow, 2026-11-11): the calls that form a closed circle, found from the edges when a flow is saved, and the
// rules a loop must satisfy. packages/core flowLoops.test.ts holds the same cases for the TypeScript mirror.
public sealed class FlowLoopRulesTests
{
    [Fact]
    public void Develop_and_review_form_a_loop_entered_at_develop_with_three_rounds_by_default()
    {
        var loops = Loops(Develop());
        var loop = Assert.Single(loops);

        Assert.Equal("develop>review|develop|e2|review|3", Described(loop));
    }

    [Fact]
    public void The_loop_is_entered_where_the_calls_from_outside_lead_in_and_the_nodes_are_listed_from_there()
    {
        var definition = new FlowDefinitionInput(
            [Agent("plan"), Agent("review"), Agent("develop"), Agent("release")],
            [Edge("e1", "plan", "develop"), Edge("e2", "develop", "review"), Edge("e3", "review", "develop", "optional"), Edge("e4", "review", "release", "optional")]);
        var loop = Assert.Single(Loops(definition));

        Assert.Equal("develop>review|develop|e3|review|3", Described(loop));
        Assert.Null(FlowGraph.Of(FlowLoops.Resolved(definition)).LoopOf("release"));
        Assert.Null(FlowGraph.Of(FlowLoops.Resolved(definition)).LoopOf("plan"));
    }

    [Fact]
    public void A_three_node_circle_is_listed_from_its_entry()
    {
        var definition = new FlowDefinitionInput([Agent("review"), Agent("develop"), Agent("test")], [Edge("e1", "develop", "test"), Edge("e2", "test", "review"), Edge("e3", "review", "develop", "optional")]);
        var loop = Assert.Single(Loops(definition));

        Assert.Equal("develop>test>review|develop|e3|review|3", Described(loop));
    }

    [Fact]
    public void A_save_writes_the_loops_it_finds_and_keeps_the_maximum_the_caller_gave()
    {
        var given = Develop() with { Loops = [new FlowLoopInput("e2", 5), new FlowLoopInput("gone", 9)] };
        var written = FlowLoops.Resolved(given);
        var loop = Assert.Single(written.Loops!);

        Assert.Equal(("e2", 5, "develop>review", "develop"), (loop.ClosingEdge, loop.Max, string.Join(">", loop.Nodes!), loop.Entry));
        Assert.Equal(3, Assert.Single(FlowLoops.Resolved(Develop()).Loops!).Max);
        Assert.Null(FlowLoops.Resolved(new FlowDefinitionInput([Agent("a"), Agent("b")], [Edge("e1", "a", "b")])).Loops);
    }

    [Fact]
    public void The_stored_form_round_trips_through_the_definition_json()
    {
        var json = FlowJson.Serialize(FlowLoops.Resolved(Develop() with { Loops = [new FlowLoopInput("e2", 4)] }));
        var parsed = FlowJson.Parse(json);

        Assert.Contains("\"loops\":[{\"closingEdge\":\"e2\",\"max\":4,\"nodes\":[\"develop\",\"review\"],\"entry\":\"develop\"}]", json);
        Assert.Equal(4, FlowGraph.Of(parsed).Loops.Single().Max);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(21)]
    public void A_maximum_outside_one_to_twenty_is_refused(int max)
    {
        var problem = FlowDefinitionRules.Check(Develop() with { Loops = [new FlowLoopInput("e2", max)] });

        Assert.Equal($"The loop through \"develop\", \"review\": the maximum rounds (passes through the loop in total) is a whole number from 1 to 20 (got {max}).", problem?.Detail);
    }

    [Fact]
    public void A_loop_of_required_calls_only_is_refused_as_before()
    {
        var definition = new FlowDefinitionInput([Agent("develop"), Agent("review")], [Edge("e1", "develop", "review"), Edge("e2", "review", "develop")]);

        Assert.StartsWith("Required edges form a cycle through", FlowDefinitionRules.Check(definition)?.Detail);
    }

    [Fact]
    public void The_call_back_into_the_entry_must_be_optional()
    {
        var definition = new FlowDefinitionInput([Agent("plan"), Agent("develop"), Agent("review")], [Edge("e0", "plan", "develop"), Edge("e1", "develop", "review"), Edge("e2", "review", "develop")]);

        Assert.Equal("Edge \"e2\": the call from \"review\" back to \"develop\" closes a loop, so it must be optional (the agent of \"review\" decides whether to go another round).", FlowLoops.Of(definition).Problem?.Detail);
    }

    [Fact]
    public void An_optional_call_into_the_circle_with_the_required_one_back_gives_the_circle_two_ways_in()
    {
        var definition = new FlowDefinitionInput(
            [Agent("plan"), Agent("develop"), Agent("review")],
            [Edge("e0", "plan", "develop"), Edge("e1", "develop", "review", "optional"), Edge("e2", "review", "develop")]);

        Assert.Equal("The loop through \"develop\", \"review\" has more than one way in (\"develop\", \"review\"); make its first call required so it is entered at one node.", FlowDefinitionRules.Check(definition)?.Detail);
    }

    [Fact]
    public void A_circle_with_two_ways_in_is_refused_naming_them()
    {
        var definition = new FlowDefinitionInput([Agent("develop"), Agent("review")], [Edge("e1", "develop", "review", "optional"), Edge("e2", "review", "develop", "optional")]);

        Assert.Equal("The loop through \"develop\", \"review\" has more than one way in (\"develop\", \"review\"); make its first call required so it is entered at one node.", FlowDefinitionRules.Check(definition)?.Detail);
    }

    [Fact]
    public void Overlapping_cycles_are_refused_naming_the_nodes()
    {
        var definition = new FlowDefinitionInput(
            [Agent("plan"), Agent("develop"), Agent("review"), Agent("test")],
            [Edge("e0", "plan", "develop"), Edge("e1", "develop", "review"), Edge("e2", "review", "develop", "optional"), Edge("e3", "review", "test"), Edge("e4", "test", "develop", "optional")]);

        Assert.Equal("Nodes \"develop\", \"review\", \"test\" form cycles that overlap or nest; a loop must be one circle of calls that shares no node with another.", FlowDefinitionRules.Check(definition)?.Detail);
    }

    [Fact]
    public void Two_separate_loops_in_one_flow_are_both_found_with_their_own_maximum()
    {
        var definition = new FlowDefinitionInput(
            [Agent("a"), Agent("b"), Agent("c"), Agent("d")],
            [Edge("e1", "a", "b"), Edge("e2", "b", "a", "optional"), Edge("e3", "b", "c", "optional"), Edge("e4", "c", "d"), Edge("e5", "d", "c", "optional")],
            Loops: [new FlowLoopInput("e5", 2)]);
        var loops = Loops(definition);

        Assert.Equal(["a:3", "c:2"], loops.Select(loop => $"{loop.Entry}:{loop.Max}"));
    }

    [Fact]
    public void A_definition_saved_before_loops_has_none_even_with_an_optional_back_edge_so_a_running_execution_is_unchanged()
    {
        var older = FlowGraph.Of(Develop());
        var named = FlowGraph.Of(Develop() with { Loops = [new FlowLoopInput("e2")] });

        Assert.Empty(older.Loops);
        Assert.Null(older.LoopOf("review"));
        Assert.Equal(["develop", "review"], Assert.Single(FlowLoops.Detected(Develop())).Nodes);
        Assert.Empty(FlowLoops.Stored(Develop()));
        Assert.Equal(3, Assert.Single(named.Loops).Max);
        Assert.DoesNotContain("loop", RunConfigs.ToElement(FlowRunConfig.Of(older, older.Node("review")!, 3)).GetRawText());
    }

    [Fact]
    public void A_required_call_from_a_loop_node_to_a_node_outside_it_is_refused_because_exits_must_be_optional()
    {
        var definition = new FlowDefinitionInput([Agent("develop"), Agent("review"), Agent("release")], [Edge("e1", "develop", "review"), Edge("e2", "review", "develop", "optional"), Edge("e3", "review", "release")]);

        Assert.Equal("Edge \"e3\": the call from \"review\" to \"release\" leaves a loop, so it must be optional (the agent decides when to leave).", FlowDefinitionRules.Check(definition)?.Detail);
        Assert.Null(FlowDefinitionRules.Check(definition with { Edges = [Edge("e1", "develop", "review"), Edge("e2", "review", "develop", "optional"), Edge("e3", "review", "release", "optional")] }));
    }

    [Fact]
    public void A_flow_the_rules_refuse_still_builds_a_graph_without_the_loop_so_an_older_flow_runs_as_it_did()
    {
        var definition = new FlowDefinitionInput([Agent("develop"), Agent("review")], [Edge("e1", "develop", "review", "optional"), Edge("e2", "review", "develop", "optional")]);

        Assert.Empty(FlowGraph.Of(definition).Loops);
    }

    [Fact]
    public void Round_one_keeps_the_plain_key_and_later_rounds_add_the_round()
    {
        Assert.Equal(("FX-1:develop", "FX-1:develop", "FX-1:develop:r2", "FX-1:develop:r10"), (FlowTaskData.KeyOf("FX-1", "develop"), FlowTaskData.KeyOf("FX-1", "develop", 1), FlowTaskData.KeyOf("FX-1", "develop", 2), FlowTaskData.KeyOf("FX-1", "develop", 10)));
        Assert.Equal((1, 2, 10, null, null, null), (FlowTaskData.RoundOfKey("FX-1:develop", "FX-1", "develop"), FlowTaskData.RoundOfKey("FX-1:develop:r2", "FX-1", "develop"), FlowTaskData.RoundOfKey("FX-1:develop:r10", "FX-1", "develop"), FlowTaskData.RoundOfKey("FX-1:review", "FX-1", "develop"), FlowTaskData.RoundOfKey("FX-1:develop:r1", "FX-1", "develop"), FlowTaskData.RoundOfKey("FX-1:develop:r02", "FX-1", "develop")));
    }

    [Fact]
    public void A_loop_node_records_its_round_and_the_last_round_takes_the_hand_back_from_the_decider_only()
    {
        var graph = FlowGraph.Of(Saved());
        var develop = graph.Node("develop")!;
        var review = graph.Node("review")!;

        Assert.Equal(("review", "ask", 3, 3, false), Shaped(FlowRunConfig.Of(graph, develop, 3)));
        Assert.Equal(("develop", "ask", 2, 3, true), Shaped(FlowRunConfig.Of(graph, review, 2)));
        Assert.Equal(("", "ask", 3, 3, true), Shaped(FlowRunConfig.Of(graph, review, 3)));
        Assert.Equal(("review", "ask", 1, 3, false), Shaped(FlowRunConfig.Of(graph, develop)));
    }

    [Fact]
    public void A_node_outside_every_loop_has_no_loop_in_its_run_config()
    {
        var graph = FlowGraph.Of(new FlowDefinitionInput([Agent("a"), Agent("b")], [Edge("e1", "a", "b")]));

        Assert.Equal("""{"approval":"ask","createTasks":["b"],"mustHandOff":["b"]}""", RunConfigs.ToElement(FlowRunConfig.Of(graph, graph.Node("a")!)).GetRawText());
        Assert.Contains("\"loop\":{\"round\":2,\"max\":3,\"decider\":true}", RunConfigs.ToElement(FlowRunConfig.Of(FlowGraph.Of(Saved()), FlowGraph.Of(Saved()).Node("review")!, 2)).GetRawText());
    }

    private static string Described(FlowLoop loop) => $"{string.Join(">", loop.Nodes)}|{loop.Entry}|{loop.ClosingEdge}|{loop.Decider}|{loop.Max}";

    private static (string Creates, string Approval, int Round, int Max, bool Decider) Shaped(PowerLoom.Domain.Tasks.Models.RunConfig config)
    {
        return (string.Join(",", config.CreateTasks!), config.Approval!, config.Loop!.Round, config.Loop.Max, config.Loop.Decider);
    }

    // Develop() as a save writes it: with its loops.
    private static FlowDefinitionInput Saved() => FlowLoops.Resolved(Develop());

    // develop → review (required); review → develop (optional, the call that goes another round). Kinds are the node ids.
    private static FlowDefinitionInput Develop() => new([Agent("develop"), Agent("review")], [Edge("e1", "develop", "review"), Edge("e2", "review", "develop", "optional")]);

    private static List<FlowLoop> Loops(FlowDefinitionInput definition)
    {
        var found = FlowLoops.Of(definition);

        Assert.True(found.Ok, found.Problem?.Detail);

        return found.Value;
    }

    private static FlowNodeInput Agent(string id) => new(id, "agent", "agent-" + id, id, "{kind} for {flow}", 1, new FlowPosition(0, 0));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);
}
