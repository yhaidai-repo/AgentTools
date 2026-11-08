using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// Which nodes start with the execution, from the edges alone: a flow has no trigger node.
public sealed class FlowGraphTests
{
    [Fact]
    public void Nodes_nothing_leads_into_start_with_the_execution()
    {
        var graph = GraphOf([Agent("a"), Agent("b"), Agent("c")], [Edge("e1", "a", "c"), Edge("e2", "b", "c")]);

        Assert.Equal(["a", "b"], graph.StartNodes.Select(node => node.Id));
    }

    [Fact]
    public void A_single_node_without_edges_is_the_start()
    {
        var graph = GraphOf([Agent("only")], []);

        Assert.Equal(["only"], graph.StartNodes.Select(node => node.Id));
        Assert.False(graph.IsOptionalOnly("only"));
    }

    [Fact]
    public void A_node_fed_only_by_optional_edges_does_not_start_and_stays_optional_only()
    {
        var graph = GraphOf([Agent("plan"), Agent("review")], [Edge("e1", "plan", "review", "optional")]);

        Assert.Equal(["plan"], graph.StartNodes.Select(node => node.Id));
        Assert.True(graph.IsOptionalOnly("review"));
        Assert.False(graph.IsOptionalOnly("plan"));
    }

    [Fact]
    public void A_node_a_required_edge_feeds_waits_even_when_an_optional_edge_feeds_it_too()
    {
        var graph = GraphOf([Agent("plan"), Agent("scout"), Agent("build")], [Edge("e1", "plan", "build"), Edge("e2", "scout", "build", "optional")]);

        Assert.Equal(["plan", "scout"], graph.StartNodes.Select(node => node.Id));
        Assert.False(graph.IsOptionalOnly("build"));
    }

    [Fact]
    public void A_node_with_an_optional_edge_out_starts_and_may_create_the_kind_it_reaches()
    {
        var graph = GraphOf([Agent("plan"), Agent("scout")], [Edge("e1", "plan", "scout", "optional")]);

        Assert.Contains("plan", graph.StartNodes.Select(node => node.Id));
        Assert.Equal(["scout"], graph.OptionalKinds("plan"));
    }

    [Fact]
    public void An_optional_back_edge_from_a_downstream_node_does_not_feed_its_target_so_the_loop_starts_at_the_first_node()
    {
        var graph = GraphOf([Agent("plan"), Agent("build")], [Edge("e1", "plan", "build"), Edge("e2", "build", "plan", "optional")]);

        Assert.Equal(["plan"], graph.StartNodes.Select(node => node.Id));
        Assert.False(graph.IsOptionalOnly("plan"));
    }

    [Fact]
    public void A_back_edge_from_any_depth_downstream_is_ignored()
    {
        var graph = GraphOf([Agent("plan"), Agent("build"), Agent("review")], [Edge("e1", "plan", "build"), Edge("e2", "build", "review"), Edge("e3", "review", "plan", "optional")]);

        Assert.Equal(["plan"], graph.StartNodes.Select(node => node.Id));
    }

    [Fact]
    public void A_node_fed_by_an_optional_edge_from_a_node_that_is_not_downstream_stays_optional_only()
    {
        var graph = GraphOf([Agent("refinement"), Agent("research")], [Edge("e1", "refinement", "research", "optional")]);

        Assert.True(graph.IsOptionalOnly("research"));
        Assert.Equal(["refinement"], graph.StartNodes.Select(node => node.Id));
    }

    [Fact]
    public void A_node_fed_only_by_an_optional_edge_from_an_unrelated_branch_stays_optional_only()
    {
        var graph = GraphOf([Agent("plan"), Agent("build"), Agent("scout"), Agent("notes")], [Edge("e1", "plan", "build"), Edge("e2", "scout", "notes", "optional"), Edge("e3", "build", "plan", "optional")]);

        Assert.True(graph.IsOptionalOnly("notes"));
        Assert.Equal(["plan", "scout"], graph.StartNodes.Select(node => node.Id));
    }

    [Fact]
    public void A_node_with_a_back_edge_and_a_forward_optional_edge_stays_optional_only()
    {
        var graph = GraphOf([Agent("first"), Agent("second"), Agent("third")], [Edge("e1", "first", "second", "optional"), Edge("e2", "second", "third"), Edge("e3", "third", "second", "optional")]);

        Assert.True(graph.IsOptionalOnly("second"));
    }

    private static FlowGraph GraphOf(List<FlowNodeInput> nodes, List<FlowEdgeInput> edges) => FlowGraph.Of(new FlowDefinitionInput(nodes, edges));

    private static FlowNodeInput Agent(string id) => new(id, "agent", "agent-" + id, id, "{kind} for {flow}", 1, new FlowPosition(0, 0));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);
}
