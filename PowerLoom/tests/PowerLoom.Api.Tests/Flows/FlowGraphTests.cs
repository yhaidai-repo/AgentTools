using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// Which nodes start with the execution, from the edges alone: a flow has no trigger node.
// What an orchestrated flow's entry may call (PermissionsFrom): every node connected to it, directly or through worker edges, and a worker's
// hand-offs (HandOffsFrom); packages/core flowPermissions.test.ts holds the same permission cases.
public sealed class FlowGraphTests
{
    // The entry is last on the canvas. e1 and e2 carry the call settings of earlier versions, e3 none; e4 is a worker's edge
    // (review → build), and no edge reaches audit.
    private static readonly FlowDefinitionInput Permissions = new(
        [Agent("build"), Agent("review"), Agent("scout"), Agent("audit"), Entry("coordinate")],
        [Edge("e1", "coordinate", "build") with { MaxCalls = 7, Mode = "task" }, Edge("e2", "coordinate", "review", "optional") with { MaxCalls = 1, Mode = "live" }, Edge("e3", "coordinate", "scout", "optional"), Edge("e4", "review", "build")],
        "auto",
        Kind: FlowKinds.Orchestrated);

    // An orchestrated flow whose edges carry fixed words: the entry calls build (required), scout and advise; build → review → build is a
    // circle of workers' edges with a loop setting. Read as fixed edges they would be an order with a loop.
    private static readonly FlowDefinitionInput Circle = new(
        [Agent("build"), Agent("review"), Agent("scout"), Agent("advise"), Entry("coordinate")],
        [Edge("o1", "coordinate", "build") with { Mode = "task" }, Edge("o2", "coordinate", "scout", "optional") with { Mode = "task" }, Edge("o3", "coordinate", "advise"), Edge("o4", "build", "review"), Edge("o5", "review", "build", "optional")],
        "auto",
        [new FlowLoopInput("o5")],
        FlowKinds.Orchestrated);

    // plan → build → review (required), review → build closing a loop (optional), plan → scout (optional) and notes reached by nothing.
    private static readonly FlowDefinitionInput Ordered = new(
        [Agent("plan"), Agent("build"), Agent("review"), Agent("scout"), Agent("notes")],
        [Edge("e1", "plan", "build"), Edge("e2", "build", "review"), Edge("e3", "plan", "scout", "optional"), Edge("e4", "review", "build", "optional")],
        Loops: [new FlowLoopInput("e4")]);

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

    [Fact]
    public void The_entry_has_one_permission_per_edge_on_a_path_from_it_nearest_first_whatever_call_settings_an_edge_was_saved_with()
    {
        Assert.Null(FlowDefinitionRules.Check(Permissions));
        Assert.Equal(["e1 build", "e2 review", "e3 scout", "e4 build"], PermissionsOf(Permissions, "coordinate"));
    }

    [Fact]
    public void A_node_two_edges_away_is_reached_whatever_the_canvas_order_and_a_node_no_path_from_the_entry_leads_to_is_not()
    {
        List<FlowEdgeInput> edges = [Edge("c2", "build", "review", "optional"), Edge("c1", "coordinate", "build", "optional"), Edge("c3", "audit", "scout", "optional")];
        var chain = Orchestrated(edges, "auto", [Entry("coordinate"), Agent("build"), Agent("review"), Agent("scout"), Agent("audit")]);
        var graph = FlowGraph.Of(chain);

        Assert.Equal(["c1 build", "c2 review"], PermissionsOf(chain, "coordinate"));
        Assert.Equal(["review"], graph.HandOffsFrom("build").Select(permission => permission.Node.Id));
        Assert.Empty(graph.HandOffsFrom("audit"));
        Assert.Empty(graph.HandOffsFrom("coordinate"));
        Assert.Equal(["build", "review"], graph.OptionalKinds("coordinate"));
        Assert.Equal(["review"], graph.OptionalKinds("build"));
        Assert.Empty(graph.OptionalKinds("scout"));
    }

    [Fact]
    public void A_cycle_of_worker_edges_is_followed_once_and_never_leads_back_into_the_entry()
    {
        List<FlowEdgeInput> edges = [Edge("a", "coordinate", "build", "optional"), Edge("b", "build", "review", "optional"), Edge("c", "review", "build", "optional"), Edge("d", "review", "coordinate", "optional")];

        Assert.Equal(["a build", "b review", "c build"], PermissionsOf(Orchestrated(edges, "auto"), "coordinate"));
    }

    [Fact]
    public void Edges_to_the_same_worker_or_to_workers_of_the_same_kind_stay_apart()
    {
        List<FlowEdgeInput> edges = [Edge("a", "coordinate", "build", "optional"), Edge("b", "coordinate", "build", "optional"), Edge("c", "coordinate", "build-2", "optional")];
        var twice = Orchestrated(edges, "auto", [Entry("coordinate"), Agent("build"), Agent("build-2") with { Kind = "build" }]);

        Assert.Null(FlowDefinitionRules.Check(twice));
        Assert.Equal(["a build", "b build", "c build-2"], PermissionsOf(twice, "coordinate"));
    }

    [Fact]
    public void An_entry_without_edges_is_a_valid_flow_and_has_no_permission()
    {
        var alone = Orchestrated([], null);

        Assert.Null(FlowDefinitionRules.Check(alone));
        Assert.Empty(PermissionsOf(alone, "coordinate"));
    }

    [Fact]
    public void Each_edge_keeps_its_permission_whatever_order_the_edges_are_in()
    {
        var reordered = Permissions with { Edges = [.. Enumerable.Reverse(Permissions.Edges)] };

        Assert.Equal(["e3 scout", "e2 review", "e1 build", "e4 build"], PermissionsOf(reordered, "coordinate"));
    }

    [Fact]
    public void A_worker_a_node_no_edge_reaches_and_a_node_the_flow_does_not_have_get_no_permission()
    {
        Assert.Empty(PermissionsOf(Permissions, "review"));
        Assert.Empty(PermissionsOf(Permissions, "build"));
        Assert.Empty(PermissionsOf(Permissions, "audit"));
        Assert.Empty(PermissionsOf(Permissions, "nowhere"));
    }

    [Fact]
    public void The_entry_does_not_call_itself_through_an_edge_back_into_it_which_a_save_refuses()
    {
        var backIntoEntry = Permissions with { Edges = [.. Permissions.Edges, Edge("e5", "coordinate", "coordinate", "optional") with { Mode = "task" }] };

        Assert.Equal(["e1", "e2", "e3", "e4"], FlowGraph.Of(backIntoEntry).PermissionsFrom("coordinate").Select(permission => permission.EdgeId));
        Assert.Empty(PermissionsOf(backIntoEntry, "review"));
    }

    [Fact]
    public void An_approval_an_edge_was_saved_with_loads_is_not_read_and_is_not_stored_again()
    {
        const string earlier = """{"nodes":[{"id":"coordinate","type":"agent","agent":"coordinator","kind":"coordination","title":"Coordinate","position":{"x":0,"y":0},"entry":true},{"id":"build","type":"agent","agent":"builder","kind":"implement","title":"Build","position":{"x":300,"y":0}}],"edges":[{"id":"e1","from":"coordinate","to":"build","kind":"optional","approval":"ask"}],"approval":"auto","kind":"orchestrated"}""";

        var definition = FlowJson.Parse(earlier);

        Assert.Null(FlowDefinitionRules.Check(definition));
        Assert.Equal(["e1 build"], PermissionsOf(definition, "coordinate"));
        Assert.Equal("auto", FlowGraph.Of(definition).Approval);
        Assert.Equal(earlier.Replace(",\"approval\":\"ask\"", ""), FlowJson.Serialize(definition));
    }

    [Fact]
    public void A_fixed_flow_one_without_a_kind_and_one_of_an_unknown_kind_grant_nothing_even_from_a_node_marked_as_the_entry()
    {
        Assert.Empty(PermissionsOf(Permissions with { Kind = FlowKinds.Fixed }, "coordinate"));
        Assert.Empty(PermissionsOf(Permissions with { Kind = null }, "coordinate"));
        Assert.Empty(PermissionsOf(Permissions with { Kind = "parallel" }, "coordinate"));
    }

    [Fact]
    public void No_entry_or_several_entries_grant_nothing_which_a_save_refuses()
    {
        List<FlowEdgeInput> edges = [Edge("e1", "coordinate", "build", "optional")];
        var none = Orchestrated(edges, "auto", [Agent("coordinate"), Agent("build")]);
        var two = Orchestrated(edges, "auto", [Entry("coordinate"), Entry("build")]);

        Assert.Empty(PermissionsOf(none, "coordinate"));
        Assert.Empty(PermissionsOf(two, "coordinate"));
        Assert.Empty(PermissionsOf(two, "build"));
    }

    [Fact]
    public void The_kind_is_the_definitions_own_fixed_when_left_out_and_an_unknown_word_stays_as_it_is()
    {
        Assert.Equal("fixed", FlowGraph.Of(Permissions with { Kind = null }).Kind);
        Assert.Equal("fixed", FlowGraph.Of(Permissions with { Kind = FlowKinds.Fixed }).Kind);
        Assert.Equal("orchestrated", FlowGraph.Of(Permissions).Kind);
        Assert.Equal("parallel", FlowGraph.Of(Permissions with { Kind = "parallel" }).Kind);
    }

    [Fact]
    public void An_orchestrated_flow_has_no_predecessor_required_call_or_hand_back_whatever_word_its_edges_carry()
    {
        var graph = FlowGraph.Of(Circle);

        foreach (var node in graph.AgentNodes)
        {
            Assert.Equal((node.Id, "", "", ""), (node.Id, Ids(graph.RequiredPredecessors(node.Id)), Ids(graph.OptionalPredecessors(node.Id)), string.Join(",", graph.RequiredKinds(node.Id))));
        }
    }

    [Fact]
    public void The_entry_of_an_orchestrated_flow_may_create_the_kinds_of_every_node_it_reaches_once_each_and_a_worker_only_those_of_its_own_edges()
    {
        var sameKind = Circle with { Nodes = [.. Circle.Nodes, Agent("build-2") with { Kind = "build" }], Edges = [.. Circle.Edges, Edge("o6", "coordinate", "build-2", "optional") with { Mode = "task" }] };
        var graph = FlowGraph.Of(sameKind);

        Assert.Equal(["build", "scout", "advise", "review"], graph.OptionalKinds("coordinate"));
        Assert.Equal(["build"], graph.OptionalKinds("review"));
        Assert.Equal(["review"], graph.OptionalKinds("build"));
        Assert.Empty(graph.OptionalKinds("advise"));
    }

    [Fact]
    public void An_orchestrated_flow_keeps_no_loop_or_round_and_starts_only_its_entry_even_with_a_loop_setting_over_a_circle_of_workers()
    {
        var graph = FlowGraph.Of(Circle);

        Assert.Empty(graph.Loops);
        Assert.Null(graph.LoopOf("review"));
        Assert.Null(graph.StartRoundOf("build"));
        Assert.Equal(["coordinate"], graph.StartNodes.Select(node => node.Id));
    }

    [Fact]
    public void The_only_step_of_an_orchestrated_flow_is_its_entry_and_every_other_node_is_a_worker_whether_or_not_an_edge_reaches_it()
    {
        var graph = FlowGraph.Of(Permissions);

        Assert.Equal(["coordinate"], graph.StepNodes.Select(node => node.Id));
        Assert.Equal(["build", "review", "scout", "audit"], graph.AgentNodes.Where(node => graph.IsWorker(node.Id)).Select(node => node.Id));
    }

    [Fact]
    public void Every_node_is_a_step_of_a_fixed_flow_and_of_an_orchestrated_snapshot_without_exactly_one_entry()
    {
        var fixedFlow = FlowGraph.Of(Permissions with { Kind = FlowKinds.Fixed });
        var noEntry = FlowGraph.Of(Orchestrated([], null, [Agent("coordinate"), Agent("build")]));

        Assert.Equal(["build", "review", "scout", "audit", "coordinate"], fixedFlow.StepNodes.Select(node => node.Id));
        Assert.Equal(["coordinate", "build"], noEntry.StepNodes.Select(node => node.Id));
    }

    [Fact]
    public void A_flow_saved_as_fixed_keeps_every_order_accessor_of_one_without_a_kind_and_ignores_an_entry_marker()
    {
        var kindless = OrderOf(Ordered);
        var marked = Ordered with { Nodes = [.. Ordered.Nodes.Select(node => node.Id == "review" ? node with { Entry = true } : node)] };

        Assert.Equal(kindless, OrderOf(Ordered with { Kind = FlowKinds.Fixed }));
        Assert.Equal(kindless, OrderOf(marked));
    }

    private static FlowGraph GraphOf(List<FlowNodeInput> nodes, List<FlowEdgeInput> edges) => FlowGraph.Of(new FlowDefinitionInput(nodes, edges));

    private static FlowNodeInput Agent(string id) => new(id, "agent", "agent-" + id, id, "{kind} for {flow}", 1, new FlowPosition(0, 0));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static FlowNodeInput Entry(string id) => Agent(id) with { Entry = true };

    private static FlowDefinitionInput Orchestrated(List<FlowEdgeInput> edges, string? approval, List<FlowNodeInput>? nodes = null) => new(nodes ?? [Entry("coordinate"), Agent("build"), Agent("review")], edges, approval, Kind: FlowKinds.Orchestrated);

    private static IEnumerable<string> PermissionsOf(FlowDefinitionInput definition, string nodeId) => FlowGraph.Of(definition).PermissionsFrom(nodeId).Select(permission => $"{permission.EdgeId} {permission.Node.Id}");

    // Every order accessor of the graph, node by node, in one comparable list.
    private static List<string> OrderOf(FlowDefinitionInput definition)
    {
        var graph = FlowGraph.Of(definition);
        var nodes = graph.AgentNodes.Select(node => $"{node.Id}: after {Ids(graph.RequiredPredecessors(node.Id))}, optional after {Ids(graph.OptionalPredecessors(node.Id))}, calls {string.Join(",", graph.RequiredKinds(node.Id))} then {string.Join(",", graph.OptionalKinds(node.Id))}, optional-only {graph.IsOptionalOnly(node.Id)}, loop {graph.LoopOf(node.Id)?.ClosingEdge}, round {graph.StartRoundOf(node.Id)}, permissions {graph.PermissionsFrom(node.Id).Count}");

        return [$"starts {Ids(graph.StartNodes)}", $"loops {string.Join(",", graph.Loops.Select(loop => $"{loop.ClosingEdge}:{loop.Max}"))}", .. nodes];
    }

    private static string Ids(IEnumerable<FlowNodeInput> nodes) => string.Join(",", nodes.Select(node => node.Id));
}
