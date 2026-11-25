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
