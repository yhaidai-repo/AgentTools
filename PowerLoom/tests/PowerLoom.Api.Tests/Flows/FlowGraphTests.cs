using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Api.Tests.Flows;

// Which nodes start with the execution, from the edges alone: a flow has no trigger node.
// What an orchestrated flow's entry may call (PermissionsFrom), with no order taken from its edges; packages/core flowPermissions.test.ts
// holds the same permission cases.
public sealed class FlowGraphTests
{
    // The entry is last on the canvas. e1 and e2 carry their own limits, e3 none; e4 is a worker's edge (review → build), and no edge
    // reaches audit.
    private static readonly FlowDefinitionInput Permissions = new(
        [Agent("build"), Agent("review"), Agent("scout"), Agent("audit"), Entry("coordinate")],
        [Edge("e1", "coordinate", "build") with { MaxCalls = 7, Mode = "task", Approval = "auto" }, Edge("e2", "coordinate", "review", "optional") with { MaxCalls = 1, Mode = "live", Approval = "ask" }, Edge("e3", "coordinate", "scout", "optional"), Edge("e4", "review", "build")],
        "auto",
        Kind: FlowKinds.Orchestrated);

    // An orchestrated flow whose edges carry fixed words: the entry calls build (required) and scout through tasks and advise in a live
    // session; build → review → build is a circle of workers' edges with a loop setting. Read as fixed edges they would be an order with a loop.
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
    public void The_entry_has_one_permission_per_edge_out_of_it_in_edge_order_each_with_its_own_limits()
    {
        Assert.Null(FlowDefinitionRules.Check(Permissions));
        Assert.Equal(["e1 build 7 task auto", "e2 review 1 live ask", "e3 scout 5 live auto"], PermissionsOf(Permissions, "coordinate"));
    }

    [Fact]
    public void An_edge_left_without_settings_takes_5_messages_per_Coordinator_run_a_live_session_and_the_flows_approval_which_asks_when_left_out()
    {
        List<FlowEdgeInput> plain = [Edge("e1", "coordinate", "build", "optional")];

        Assert.Equal(["e1 build 5 live ask"], PermissionsOf(Orchestrated(plain, null), "coordinate"));
        Assert.Equal(["e1 build 5 live ask"], PermissionsOf(Orchestrated(plain, "ask"), "coordinate"));
        Assert.Equal(["e1 build 5 live auto"], PermissionsOf(Orchestrated(plain, "auto"), "coordinate"));
    }

    [Fact]
    public void Edges_to_the_same_worker_or_to_workers_of_the_same_kind_stay_apart_with_equal_settings()
    {
        List<FlowEdgeInput> edges = [Edge("a", "coordinate", "build", "optional") with { MaxCalls = 3, Mode = "task", Approval = "auto" }, Edge("b", "coordinate", "build", "optional") with { MaxCalls = 3, Mode = "task", Approval = "auto" }, Edge("c", "coordinate", "build-2", "optional") with { MaxCalls = 3, Mode = "task", Approval = "auto" }];
        var twice = Orchestrated(edges, "auto", [Entry("coordinate"), Agent("build"), Agent("build-2") with { Kind = "build" }]);

        Assert.Null(FlowDefinitionRules.Check(twice));
        Assert.Equal(["a build 3 task auto", "b build 3 task auto", "c build-2 3 task auto"], PermissionsOf(twice, "coordinate"));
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

        Assert.Equal(["e3 scout 5 live auto", "e2 review 1 live ask", "e1 build 7 task auto"], PermissionsOf(reordered, "coordinate"));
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
    public void No_worker_calls_another_and_the_entry_does_not_call_itself_through_an_edge_back_into_it_which_a_save_refuses()
    {
        var backIntoEntry = Permissions with { Edges = [.. Permissions.Edges, Edge("e5", "coordinate", "coordinate", "optional") with { Mode = "task" }] };

        Assert.Equal(["e1", "e2", "e3"], FlowGraph.Of(backIntoEntry).PermissionsFrom("coordinate").Select(permission => permission.EdgeId));
        Assert.Empty(PermissionsOf(backIntoEntry, "review"));
    }

    [Fact]
    public void Ask_on_the_flow_or_the_edge_wins_and_auto_needs_both_an_edge_without_its_own_taking_the_flows_and_a_flow_without_one_asking()
    {
        string?[] levels = [null, "ask", "auto"];
        var effective = levels.SelectMany(flow => levels.Select(edge => $"{flow ?? "none"} {edge ?? "inherited"} {ApprovalOf(flow, Edge("e1", "coordinate", "build", "optional") with { Approval = edge })}"));

        Assert.Equal(["none inherited ask", "none ask ask", "none auto ask", "ask inherited ask", "ask ask ask", "ask auto ask", "auto inherited auto", "auto ask ask", "auto auto auto"], effective);
    }

    [Fact]
    public void A_nodes_own_approval_kept_only_for_flows_saved_with_it_does_not_turn_an_ask_into_an_auto()
    {
        List<FlowNodeInput> autoNodes = [Entry("coordinate") with { Approval = "auto" }, Agent("build") with { Approval = "auto" }];
        var inherited = Edge("e1", "coordinate", "build", "optional");

        Assert.Equal("ask", ApprovalOf(null, inherited, autoNodes));
        Assert.Equal("ask", ApprovalOf("ask", inherited, autoNodes));
        Assert.Equal("ask", ApprovalOf("auto", inherited with { Approval = "ask" }, autoNodes));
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
    public void Only_the_entry_of_an_orchestrated_flow_may_create_and_only_the_kinds_of_its_task_mode_workers_once_each()
    {
        var sameKind = Circle with { Nodes = [.. Circle.Nodes, Agent("build-2") with { Kind = "build" }], Edges = [.. Circle.Edges, Edge("o6", "coordinate", "build-2", "optional") with { Mode = "task" }] };
        var graph = FlowGraph.Of(sameKind);

        Assert.Equal(["build", "scout"], graph.OptionalKinds("coordinate"));
        Assert.Empty(graph.OptionalKinds("review"));
        Assert.Empty(graph.OptionalKinds("build"));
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

    private static IEnumerable<string> PermissionsOf(FlowDefinitionInput definition, string nodeId) => FlowGraph.Of(definition).PermissionsFrom(nodeId).Select(permission => $"{permission.EdgeId} {permission.Node.Id} {permission.MaxCalls} {permission.Mode} {permission.Approval}");

    private static string? ApprovalOf(string? flowApproval, FlowEdgeInput edge, List<FlowNodeInput>? nodes = null) => FlowGraph.Of(Orchestrated([edge], flowApproval, nodes ?? [Entry("coordinate"), Agent("build")])).PermissionsFrom("coordinate").FirstOrDefault()?.Approval;

    // Every order accessor of the graph, node by node, in one comparable list.
    private static List<string> OrderOf(FlowDefinitionInput definition)
    {
        var graph = FlowGraph.Of(definition);
        var nodes = graph.AgentNodes.Select(node => $"{node.Id}: after {Ids(graph.RequiredPredecessors(node.Id))}, optional after {Ids(graph.OptionalPredecessors(node.Id))}, calls {string.Join(",", graph.RequiredKinds(node.Id))} then {string.Join(",", graph.OptionalKinds(node.Id))}, optional-only {graph.IsOptionalOnly(node.Id)}, loop {graph.LoopOf(node.Id)?.ClosingEdge}, round {graph.StartRoundOf(node.Id)}, permissions {graph.PermissionsFrom(node.Id).Count}");

        return [$"starts {Ids(graph.StartNodes)}", $"loops {string.Join(",", graph.Loops.Select(loop => $"{loop.ClosingEdge}:{loop.Max}"))}", .. nodes];
    }

    private static string Ids(IEnumerable<FlowNodeInput> nodes) => string.Join(",", nodes.Select(node => node.Id));
}
