using DevSecrets.DevHub.Config;
using System.Text.Json.Nodes;

namespace DevHub.AppHost.Tests.Config;

// An app save changes only the fields it sends: nothing else of the resource is removed or reordered.
public sealed class AppChangesTests
{
    private const string Api = """
        {
          "type": "dotnet",
          "note": "The API",
          "repo": "shop",
          "path": "Api/Api.csproj",
          "launchProfile": "Development",
          "port": 9977,
          "health": { "url": "@values:local:api-url", "anyResponse": true },
          "configProjects": ["shop/Api/Api.csproj"],
          "dependsOn": ["broker"],
          "configurable": ["workers"],
          "hooks": { "beforeStart": ["patches", { "name": "identity", "path": "Api" }] },
          "targets": { "orders": { "dev": "@values:dev:orders-url" } }
        }
        """;

    [Fact]
    public void Saving_one_field_leaves_every_other_field_as_it_was()
    {
        var resources = ResourcesWithApi();

        AppChanges.Apply(resources, "api", Fields("""{ "note": "The shop's API" }"""));

        var expected = JsonNode.Parse(Api)!.AsObject();

        expected["note"] = "The shop's API";

        Assert.Equal(expected.ToJsonString(), resources["api"]!.ToJsonString());
    }

    [Fact]
    public void Saving_unchanged_fields_in_another_order_keeps_the_resource_as_it_was()
    {
        var resources = ResourcesWithApi();

        AppChanges.Apply(resources, "api", Fields("""
            { "hooks": { "beforeStart": ["patches", { "name": "identity", "path": "Api" }] }, "port": 9977, "repo": "shop", "note": " The API " }
            """));

        Assert.Equal(JsonNode.Parse(Api)!.ToJsonString(), resources["api"]!.ToJsonString());
    }

    [Fact]
    public void A_field_sent_empty_is_removed()
    {
        var resources = ResourcesWithApi();

        AppChanges.Apply(resources, "api", Fields("""{ "dependsOn": [], "note": "", "health": null, "consumesBus": false }"""));

        var api = resources["api"]!.AsObject();

        Assert.False(api.ContainsKey("dependsOn"));
        Assert.False(api.ContainsKey("note"));
        Assert.False(api.ContainsKey("health"));
        Assert.False(api.ContainsKey("consumesBus"));
        Assert.Equal(9977, api["port"]!.GetValue<int>());
    }

    [Fact]
    public void A_new_app_starts_with_its_type_and_takes_the_fields_in_a_fixed_order()
    {
        var resources = ResourcesWithApi();

        AppChanges.Apply(resources, "cache", Fields("""{ "port": 6380, "path": "redis:7", "type": "container" }"""));

        Assert.Equal(["type", "path", "port"], resources["cache"]!.AsObject().Select(field => field.Key));
        Assert.Equal("container", resources["cache"]!["type"]!.GetValue<string>());
    }

    [Fact]
    public void Fields_DevHub_does_not_edit_are_named()
    {
        var uneditable = AppChanges.UneditableKeys(Fields("""{ "note": "x", "targets": {}, "configurable": [] }"""));

        Assert.Equal(["targets", "configurable"], uneditable);
    }

    private static JsonObject ResourcesWithApi() => new() { ["api"] = JsonNode.Parse(Api) };

    private static JsonObject Fields(string json) => JsonNode.Parse(json)!.AsObject();
}
