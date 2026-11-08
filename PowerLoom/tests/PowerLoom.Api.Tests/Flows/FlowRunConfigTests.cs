using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// The run config a flow sets on a node's task (node calls, user decision 2026-11-08): the node's calls and the kinds it may
// hand back to are what its run may create, replacing its agent's canAssign; its required calls are what it must hand off
// to. packages/core flowRunConfig.test.ts holds the same cases for the tasks agents create.
public sealed class FlowRunConfigTests
{
    // plan → build (required) → review (required); plan → scout (optional); review → build (optional, a hand-back loop).
    private static readonly FlowDefinitionInput Definition = new(
        [Node("plan"), Node("build") with { Approval = "auto" }, Node("review"), Node("scout")],
        [Edge("e1", "plan", "build", "required"), Edge("e2", "build", "review", "required"), Edge("e3", "plan", "scout", "optional"), Edge("e4", "review", "build", "optional")]);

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

    private static RunConfig ConfigOf(string node)
    {
        var graph = FlowGraph.Of(Definition);

        return FlowRunConfig.Of(graph, graph.Node(node)!);
    }

    private static (string?, string, string) Shaped(RunConfig config) => (config.Approval, string.Join(",", config.CreateTasks!), string.Join(",", config.MustHandOff!));

    private static FlowNodeInput Node(string id) => new(id, "agent", "agent-" + id, id, "{kind} for {flow}", 1, new FlowPosition(0, 0));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind) => new(id, from, to, kind);
}
