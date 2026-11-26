using System.Text.RegularExpressions;
using PowerLoom.Domain.Tasks;

namespace PowerLoom.Api.Tests.Agents;

// The dispatch resolves a task's provider from the same catalog the runner uses; this keeps the C# list equal to AgentConfig's.
public sealed partial class ModelProvidersTests
{
    private const string CatalogFile = "AgentConfig/src/modelCatalogData.ts";

    [Fact]
    public void The_catalog_lists_the_same_models_and_providers_as_AgentConfig()
    {
        var bundled = BundledModels(File.ReadAllText(CatalogPath()));

        Assert.Equal(bundled.OrderBy(entry => entry.Key), ModelProviders.Catalog.OrderBy(entry => entry.Key));
    }

    [Theory]
    [InlineData(null, "anthropic")]
    [InlineData("{}", "anthropic")]
    [InlineData("{\"runModel\":{\"model\":\"gpt-6.1-sol\",\"effort\":\"medium\"}}", "openai-codex")]
    [InlineData("{\"runModel\":{\"model\":\"claude-opus-5-5\"}}", "anthropic")]
    [InlineData("{\"runModel\":{\"model\":\"not-in-the-catalog\"}}", "anthropic")]
    public void A_task_runs_on_its_own_models_provider_and_else_on_its_agents(string? data, string expected)
    {
        Assert.Equal(expected, ModelProviders.OfTask(data, "anthropic"));
    }

    private static Dictionary<string, string> BundledModels(string source)
    {
        return CatalogEntry().Matches(source).ToDictionary(match => match.Groups["model"].Value, match => match.Groups["provider"].Value);
    }

    private static string CatalogPath()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);

        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, CatalogFile)))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);

        return Path.Combine(directory.FullName, CatalogFile);
    }

    [GeneratedRegex(""""\{\s*provider:\s*"(?<provider>[^"]+)",\s*model:\s*"(?<model>[^"]+)"""")]
    private static partial Regex CatalogEntry();
}
