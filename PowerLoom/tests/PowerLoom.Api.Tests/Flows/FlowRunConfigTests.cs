using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// The run config a flow sets on a node's task (node calls, user decision 2026-11-08): the node's calls and the kinds it may
// hand back to are what its run may create, replacing its agent's canAssign; its required calls are what it must hand off
// to. packages/core flowRunConfig.test.ts holds the same cases for the tasks agents create.
public sealed class FlowRunConfigTests
{
    private const string Nothing = """{"approval":"auto","createTasks":[],"mustHandOff":[]}""";

    // plan → build (required) → review (required); plan → scout (optional); review → build (optional, a hand-back loop).
    private static readonly FlowDefinitionInput Definition = new(
        [Node("plan"), Node("build") with { Approval = "auto" }, Node("review"), Node("scout")],
        [Edge("e1", "plan", "build", "required"), Edge("e2", "build", "review", "required"), Edge("e3", "plan", "scout", "optional"), Edge("e4", "review", "build", "optional")]);

    // The entry (coordinate) is last on the canvas. It may call build, scout, build-2 (build's kind) and advise, one of those edges
    // saying required (no order in an orchestrated flow); o1 to o3 carry the call settings of earlier versions, o4 a live mode.
    // build → review → build is a circle of workers' edges with a loop setting, which an orchestrated flow never reads.
    private static readonly FlowDefinitionInput Orchestrated = new(
        [Node("build"), Node("build-2") with { Kind = "build" }, Node("review"), Node("scout"), Node("advise"), Node("coordinate") with { Entry = true }],
        [Edge("o1", "coordinate", "build", "required") with { Mode = "task" }, Edge("o2", "coordinate", "scout", "optional") with { Mode = "task", MaxCalls = 2 }, Edge("o3", "coordinate", "build-2", "optional") with { Mode = "task" }, Edge("o4", "coordinate", "advise", "required") with { Mode = "live" }, Edge("o5", "build", "review", "required"), Edge("o6", "review", "build", "optional")],
        "auto",
        [new FlowLoopInput("o6")],
        FlowKinds.Orchestrated);

    [Fact]
    public void A_node_lists_its_required_then_optional_calls_and_must_hand_off_the_required_ones()
    {
        var config = ConfigOf("plan");

        Assert.Equal(("ask", "build,scout", "build"), Shaped(config));
    }

    [Fact]
    public void A_node_may_hand_back_to_the_kinds_of_its_required_predecessors_and_takes_its_own_approval()
    {
        var config = ConfigOf("build");

        Assert.Equal(("auto", "review,plan", "review"), Shaped(config));
    }

    [Fact]
    public void A_node_with_no_calls_may_create_only_what_it_hands_back_to_and_must_hand_off_nothing()
    {
        Assert.Equal(("ask", "", ""), Shaped(ConfigOf("scout")));
        Assert.Equal(("ask", "build", ""), Shaped(ConfigOf("review")));
    }

    [Fact]
    public void The_flows_mode_is_the_default_approval()
    {
        var graph = FlowGraph.Of(Definition with { Approval = "auto" });

        Assert.Equal("auto", FlowRunConfig.Of(graph, graph.Node("plan")!).Approval);
        Assert.Equal("auto", FlowRunConfig.Of(graph, graph.Node("build")!).Approval);
    }

    [Fact]
    public void The_config_is_stored_with_the_calls_and_without_the_old_next_step()
    {
        var json = RunConfigs.ToElement(ConfigOf("plan")).GetRawText();

        Assert.Equal("""{"approval":"ask","createTasks":["build","scout"],"mustHandOff":["build"]}""", json);
    }

    [Fact]
    public void An_orchestrated_entry_may_create_the_kinds_of_every_node_it_reaches_once_each_and_must_hand_off_none_whatever_its_edges_carry()
    {
        Assert.Null(FlowDefinitionRules.Check(Orchestrated));
        Assert.Equal("""{"approval":"auto","createTasks":["build","scout","advise","review"],"mustHandOff":[]}""", JsonOf(Orchestrated, "coordinate"));
    }

    [Fact]
    public void An_orchestrated_entry_with_no_worker_may_create_nothing()
    {
        var alone = Orchestrated with { Edges = [] };

        Assert.Equal(Nothing, JsonOf(alone, "coordinate"));
    }

    [Fact]
    public void An_orchestrated_worker_may_create_only_what_its_own_edges_lead_to_and_must_hand_off_none()
    {
        foreach (var node in new[] { "build-2", "scout", "advise" })
        {
            Assert.Equal((node, Nothing), (node, JsonOf(Orchestrated, node)));
        }

        Assert.Equal("""{"approval":"auto","createTasks":["review"],"mustHandOff":[]}""", JsonOf(Orchestrated, "build"));
        Assert.Equal("""{"approval":"auto","createTasks":["build"],"mustHandOff":[]}""", JsonOf(Orchestrated, "review"));
    }

    [Fact]
    public void An_orchestrated_flow_keeps_no_loop_or_round_even_with_a_loop_setting_over_a_circle_of_its_workers()
    {
        Assert.Equal("""{"approval":"auto","createTasks":["build"],"mustHandOff":[]}""", JsonOf(Orchestrated, "review", 3));
        Assert.Equal("""{"approval":"auto","createTasks":["review"],"mustHandOff":[]}""", JsonOf(Orchestrated, "build", 2));
    }

    [Fact]
    public void An_orchestrated_entry_may_create_the_same_kinds_whatever_order_the_edges_are_in_with_no_call_it_must_make()
    {
        var reordered = Orchestrated with { Edges = [.. Enumerable.Reverse(Orchestrated.Edges)] };

        Assert.Equal(ConfigOf(Orchestrated, "coordinate").CreateTasks!.Order(), ConfigOf(reordered, "coordinate").CreateTasks!.Order());
        Assert.Empty(ConfigOf(reordered, "coordinate").MustHandOff!);
    }

    [Fact]
    public void No_node_of_a_flow_of_an_unknown_kind_may_create_anything()
    {
        var unknown = Orchestrated with { Kind = "parallel" };

        Assert.Equal(Nothing, JsonOf(unknown, "coordinate"));
        Assert.Equal(Nothing, JsonOf(unknown, "build"));
    }

    [Fact]
    public void A_flow_saved_as_fixed_keeps_the_config_of_one_without_a_kind_for_every_node_and_round_and_ignores_an_entry_marker()
    {
        var looped = Definition with { Loops = [new FlowLoopInput("e4")] };
        var saved = looped with { Kind = FlowKinds.Fixed };
        var marked = looped with { Nodes = [.. looped.Nodes.Select(node => node.Id == "review" ? node with { Entry = true } : node)] };
        var cases = looped.Nodes.SelectMany(node => new[] { 1, 2, 3 }.Select(round => (node.Id, round))).ToList();

        foreach (var (id, round) in cases)
        {
            Assert.Equal((id, round, JsonOf(looped, id, round)), (id, round, JsonOf(saved, id, round)));
            Assert.Equal((id, round, JsonOf(looped, id, round)), (id, round, JsonOf(marked, id, round)));
        }
    }

    private static RunConfig ConfigOf(string node)
    {
        var graph = FlowGraph.Of(Definition);

        return FlowRunConfig.Of(graph, graph.Node(node)!);
    }

    private static RunConfig ConfigOf(FlowDefinitionInput definition, string node, int round = 1)
    {
        var graph = FlowGraph.Of(definition);

        return FlowRunConfig.Of(graph, graph.Node(node)!, round);
    }

    private static string JsonOf(FlowDefinitionInput definition, string node, int round = 1) => RunConfigs.ToElement(ConfigOf(definition, node, round)).GetRawText();

    private static (string?, string, string) Shaped(RunConfig config) => (config.Approval, string.Join(",", config.CreateTasks!), string.Join(",", config.MustHandOff!));

    private static FlowNodeInput Node(string id) => new(id, "agent", "agent-" + id, id, "{kind} for {flow}", 1, new FlowPosition(0, 0));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind) => new(id, from, to, kind);
}
