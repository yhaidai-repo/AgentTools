using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using System.Text.Json.Nodes;

namespace PowerLoom.Api.Tests.Flows;

// Flow kinds (stage 3b): the edges of a fixed flow are the order of its nodes, the edges of an orchestrated flow are what its one entry
// node (the Coordinator) may call. Each case is a definition as the flow and execution rows store it (FlowJson), read the way a save
// checks it (FlowDefinitionRules) and the engine starts it (FlowGraph), so no host is needed.
public sealed class FlowKindRulesTests
{
    [Fact]
    public void An_orchestrated_flow_whose_only_node_is_its_entry_is_valid_and_starts_that_node()
    {
        var definition = Definition("orchestrated", [Entry("coordinate")]);

        Assert.Null(ProblemOf(definition));
        Assert.Equal(["coordinate"], StartOf(definition));
    }

    [Fact]
    public void An_orchestrated_flow_without_an_entry_is_refused()
    {
        var definition = Definition("orchestrated", [Node("coordinate"), Node("build")], [Edge("e1", "coordinate", "build", "optional")]);

        Assert.Equal("An orchestrated flow needs an entry node (its Coordinator): mark one node as the entry.", ProblemOf(definition));
    }

    [Fact]
    public void An_orchestrated_flow_with_two_entries_is_refused()
    {
        var definition = Definition("orchestrated", [Entry("coordinate"), Entry("build")]);

        Assert.Equal("An orchestrated flow has exactly one entry node, but 2 are marked: \"coordinate\", \"build\".", ProblemOf(definition));
    }

    [Fact]
    public void An_orchestrated_flow_with_an_edge_into_its_entry_is_refused()
    {
        var definition = Definition("orchestrated", [Entry("coordinate"), Node("build")], [Edge("e2", "build", "coordinate", "optional")]);

        Assert.Equal("Edge \"e2\" leads into the entry node \"coordinate\"; nothing calls the entry of an orchestrated flow.", ProblemOf(definition));
    }

    [Fact]
    public void An_orchestrated_entry_after_a_disconnected_node_is_the_only_node_that_starts()
    {
        var definition = Definition("orchestrated", [Node("scout"), Entry("coordinate")]);

        Assert.Null(ProblemOf(definition));
        Assert.Equal(["coordinate"], StartOf(definition));
    }

    [Fact]
    public void An_orchestrated_flow_without_exactly_one_entry_starts_no_node_in_its_place()
    {
        var noEntry = Definition("orchestrated", [Node("scout"), Node("coordinate")]);
        var twoEntries = Definition("orchestrated", [Entry("scout"), Entry("coordinate")]);

        Assert.Empty(StartOf(noEntry));
        Assert.Empty(StartOf(twoEntries));
    }

    [Fact]
    public void A_flow_without_a_kind_or_with_the_fixed_kind_starts_every_node_nothing_leads_into_and_ignores_an_entry_marker()
    {
        var omitted = Definition(null, [Node("scout"), Entry("coordinate")]);
        var explicitFixed = Definition("fixed", [Node("scout"), Entry("coordinate")]);

        Assert.Equal(["scout", "coordinate"], StartOf(omitted));
        Assert.Equal(["scout", "coordinate"], StartOf(explicitFixed));
    }

    [Fact]
    public void A_kind_that_is_neither_fixed_nor_orchestrated_is_refused_and_starts_no_node()
    {
        var definition = Definition("parallel", [Entry("coordinate")]);

        Assert.Equal("Kind \"parallel\" isn't \"fixed\" or \"orchestrated\".", ProblemOf(definition));
        Assert.Empty(StartOf(definition));
    }

    [Fact]
    public void Orchestrated_permission_edges_skip_the_fixed_order_rules()
    {
        var afterOptional = Definition("orchestrated", Canvas(), [Edge("e1", "coordinate", "research", "optional"), Edge("e2", "research", "build")]);
        var workerCycle = Definition("orchestrated", Canvas(), [Edge("e1", "coordinate", "research"), Edge("e2", "research", "build"), Edge("e3", "build", "research")]);

        Assert.Null(ProblemOf(afterOptional));
        Assert.Null(ProblemOf(workerCycle));
    }

    [Fact]
    public void A_fixed_flow_keeps_refusing_the_edges_an_orchestrated_flow_allows()
    {
        var afterOptional = Definition(null, Canvas(), [Edge("e1", "coordinate", "research", "optional"), Edge("e2", "research", "build")]);
        var workerCycle = Definition("fixed", Canvas(), [Edge("e1", "coordinate", "research"), Edge("e2", "research", "build"), Edge("e3", "build", "research")]);

        Assert.Equal("Edge \"e2\": \"build\" can't wait for \"research\", which only optional edges lead into (its task may never be created).", ProblemOf(afterOptional));
        Assert.Equal("Required edges form a cycle through \"research\".", ProblemOf(workerCycle));
    }

    [Fact]
    public void An_edge_setting_outside_its_words_or_below_one_call_is_refused()
    {
        Assert.Equal("Edge \"e1\": maxCalls is at least 1.", ProblemOf(Permission(With(Permitted(), "maxCalls", 0))));
        Assert.Equal("Edge \"e1\": maxCalls is at least 1.", ProblemOf(Permission(With(Permitted(), "maxCalls", -3))));
        Assert.Equal("Edge \"e1\": mode \"batch\" isn't \"live\" or \"task\".", ProblemOf(Permission(With(Permitted(), "mode", "batch"))));
        Assert.Equal("Edge \"e1\": approval \"maybe\" isn't \"ask\" or \"auto\".", ProblemOf(Permission(With(Permitted(), "approval", "maybe"))));
    }

    [Fact]
    public void Edge_settings_in_their_words_are_valid_and_each_may_be_left_out()
    {
        Assert.Null(ProblemOf(Permission(Limited(Permitted(), 1, "live", "auto"))));
        Assert.Null(ProblemOf(Permission(Limited(Permitted(), 7, "task", "ask"))));
        Assert.Null(ProblemOf(Permission(Permitted())));
    }

    [Fact]
    public void The_kind_the_entry_and_the_edge_settings_survive_the_stored_definition_json()
    {
        var definition = Definition("orchestrated", [Entry("coordinate"), Node("build")], [Limited(Permitted(), 7, "task", "ask")]);
        var stored = JsonNode.Parse(FlowJson.Serialize(definition))!;
        var nodes = stored["nodes"]!.AsArray();
        var edge = stored["edges"]![0]!;

        Assert.Equal("orchestrated", (string?)stored["kind"]);
        Assert.Equal((true, (bool?)null), ((bool?)nodes[0]!["entry"], (bool?)nodes[1]!["entry"]));
        Assert.Equal((7, "task", "ask"), ((int?)edge["maxCalls"], (string?)edge["mode"], (string?)edge["approval"]));
    }

    [Fact]
    public void A_definition_saved_without_the_new_fields_is_stored_without_them()
    {
        var stored = JsonNode.Parse(FlowJson.Serialize(Definition(null, [Node("plan"), Node("build")], [Edge("e1", "plan", "build")])))!;
        var edge = stored["edges"]![0]!;

        Assert.False(Has(stored, "kind"));
        Assert.All(stored["nodes"]!.AsArray(), node => Assert.False(Has(node!, "entry")));
        Assert.Equal((false, false, false), (Has(edge, "maxCalls"), Has(edge, "mode"), Has(edge, "approval")));
    }

    [Fact]
    public void An_orchestrated_definition_stores_only_the_edge_settings_it_was_given()
    {
        var definition = Definition("orchestrated", [Entry("coordinate"), Node("build"), Node("review")], [With(Edge("e1", "coordinate", "build", "optional"), "mode", "task"), Edge("e2", "coordinate", "review", "optional")]);
        var edges = JsonNode.Parse(FlowJson.Serialize(definition))!["edges"]!.AsArray();

        Assert.Equal(("task", false, false), ((string?)edges[0]!["mode"], Has(edges[0]!, "maxCalls"), Has(edges[0]!, "approval")));
        Assert.Equal((false, false, false), (Has(edges[1]!, "maxCalls"), Has(edges[1]!, "mode"), Has(edges[1]!, "approval")));
    }

    [Fact]
    public void An_orchestrated_entry_last_on_the_canvas_starts_alone_whatever_its_edges_and_their_order()
    {
        var forward = Definition("orchestrated", EntryLast(), [Limited(Edge("e1", "coordinate", "build", "optional"), 3, "task", "ask"), Edge("e2", "coordinate", "review"), Edge("e3", "build", "review")]);
        var reversed = Definition("orchestrated", EntryLast(), [Edge("e3", "build", "review"), Edge("e2", "coordinate", "review"), Limited(Edge("e1", "coordinate", "build", "optional"), 3, "task", "ask")]);

        Assert.Null(ProblemOf(forward));
        Assert.Null(ProblemOf(reversed));
        Assert.Equal(["coordinate"], StartOf(forward));
        Assert.Equal(["coordinate"], StartOf(reversed));
    }

    // Read back from its row and stored again, an orchestrated definition is the same text: every edge stays apart with its own settings,
    // two edges with the same limits included, and none left out gets a default written in.
    [Fact]
    public void An_orchestrated_definition_read_back_and_stored_again_keeps_every_edge_apart_with_its_own_settings()
    {
        var definition = Definition("orchestrated", EntryLast(), [Limited(Edge("e1", "coordinate", "build", "optional"), 1, "live", "ask"), Limited(Edge("e2", "coordinate", "review", "optional"), 7, "task", "auto"), Limited(Edge("e3", "coordinate", "scout", "optional"), 7, "task", "auto"), Edge("e4", "coordinate", "build")]);
        var stored = FlowJson.Serialize(definition);
        var again = FlowJson.Parse(stored);
        var edges = JsonNode.Parse(FlowJson.Serialize(again))!["edges"]!.AsArray();

        Assert.Equal(stored, FlowJson.Serialize(again));
        Assert.Equal(["e1", "e2", "e3", "e4"], edges.Select(edge => (string?)edge!["id"]));
        Assert.Equal([(1, "live", "ask"), (7, "task", "auto"), (7, "task", "auto")], again.Edges.Take(3).Select(edge => (edge.MaxCalls!.Value, edge.Mode!, edge.Approval!)));
        Assert.Equal((false, false, false), (Has(edges[3]!, "maxCalls"), Has(edges[3]!, "mode"), Has(edges[3]!, "approval")));
        Assert.Equal(["coordinate"], StartOf(again));
    }

    // An execution row written before kinds: no kind, entry or edge setting, its loop written in. Read back it is a fixed flow (its rules,
    // start node and loop as before), and stored again it is the same text, with none of the new fields.
    [Fact]
    public void A_snapshot_saved_before_kinds_reads_as_fixed_and_is_stored_again_unchanged()
    {
        const string old = """{"nodes":[{"id":"plan","type":"agent","agent":"planner","kind":"planning","title":"Plan {flow}","runs":1,"position":{"x":0,"y":0}},{"id":"build","type":"agent","agent":"builder","kind":"implementation","title":"Build {flow}","runs":2,"position":{"x":300,"y":0}}],"edges":[{"id":"e1","from":"plan","to":"build","kind":"required"},{"id":"e2","from":"build","to":"plan","kind":"optional"}],"approval":"ask","loops":[{"closingEdge":"e2","max":3,"nodes":["plan","build"],"entry":"plan"}]}""";
        var snapshot = FlowJson.Parse(old);
        var loop = Assert.Single(FlowGraph.Of(snapshot).Loops);

        Assert.Null(snapshot.Kind);
        Assert.Null(ProblemOf(snapshot));
        Assert.Equal(["plan"], StartOf(snapshot));
        Assert.Equal(("e2", "plan", "build", 3), (loop.ClosingEdge, loop.Entry, loop.Decider, loop.Max));
        Assert.Equal(old, FlowJson.Serialize(snapshot));
    }

    [Fact]
    public void A_flow_without_a_kind_keeps_its_order_loop_and_cycle_rules() => AssertFixedRules(null);

    [Fact]
    public void A_flow_saved_as_fixed_keeps_the_same_order_loop_and_cycle_rules() => AssertFixedRules("fixed");

    // A fixed flow, its kind left out or given: develop and review form a loop entered from plan, and two required edges in a circle
    // are refused.
    private static void AssertFixedRules(string? kind)
    {
        var looped = Definition(kind, [Node("plan"), Node("develop"), Node("review")], [Edge("e1", "plan", "develop"), Edge("e2", "develop", "review"), Edge("e3", "review", "develop", "optional")]);
        var cycle = Definition(kind, [Node("a"), Node("b")], [Edge("e1", "a", "b"), Edge("e2", "b", "a")]);
        var loop = Assert.Single(FlowLoops.Resolved(looped).Loops!);

        Assert.Null(ProblemOf(looped));
        Assert.Equal(["plan"], StartOf(looped));
        Assert.Equal(("e3", "develop", 3), (loop.ClosingEdge, loop.Entry, loop.Max));
        Assert.Equal("Required edges form a cycle through \"a\".", ProblemOf(cycle));
    }

    private static FlowDefinitionInput Definition(string? kind, JsonArray nodes, JsonArray? edges = null)
    {
        var definition = new JsonObject { ["nodes"] = nodes, ["edges"] = edges ?? new JsonArray() };

        if (kind is not null)
        {
            definition["kind"] = kind;
        }

        return FlowJson.Parse(definition.ToJsonString());
    }

    // The entry and one worker it may call through the edge given.
    private static FlowDefinitionInput Permission(JsonObject edge) => Definition("orchestrated", [Entry("coordinate"), Node("build")], [edge]);

    private static JsonArray Canvas() => [Entry("coordinate"), Node("research"), Node("build")];

    // The workers the entry may call, a node nothing connects to, then the entry last on the canvas.
    private static JsonArray EntryLast() => [Node("build"), Node("review"), Node("scout"), Entry("coordinate")];

    private static bool Has(JsonNode json, string name) => json.AsObject().ContainsKey(name);

    private static string? ProblemOf(FlowDefinitionInput definition) => FlowDefinitionRules.Check(definition)?.Detail;

    private static IEnumerable<string> StartOf(FlowDefinitionInput definition) => FlowGraph.Of(definition).StartNodes.Select(node => node.Id);

    private static JsonObject Node(string id) => new() { ["id"] = id, ["type"] = "agent", ["agent"] = "agent-" + id, ["kind"] = id, ["title"] = "{kind} for {flow}", ["runs"] = 1, ["position"] = new JsonObject { ["x"] = 0, ["y"] = 0 } };

    private static JsonObject Entry(string id) => With(Node(id), "entry", true);

    private static JsonObject Edge(string id, string from, string to, string kind = "required") => new() { ["id"] = id, ["from"] = from, ["to"] = to, ["kind"] = kind };

    private static JsonObject Permitted() => Edge("e1", "coordinate", "build", "optional");

    private static JsonObject Limited(JsonObject edge, int maxCalls, string mode, string approval)
    {
        edge["maxCalls"] = maxCalls;
        edge["mode"] = mode;
        edge["approval"] = approval;

        return edge;
    }

    private static JsonObject With(JsonObject json, string name, JsonNode? value)
    {
        json[name] = value;

        return json;
    }
}
