namespace PowerLoom.Domain.Tasks;

// The provider that runs each model of AgentConfig's catalog (BUNDLED_MODELS in AgentConfig/src/modelCatalogData.ts); the runner
// resolves a task's own model with the same list (packages/core withTaskModel), and ModelProvidersTests keeps the two equal.
public static class ModelProviders
{
    private static readonly Dictionary<string, string> ByModel = new()
    {
        ["claude-opus-5-5"] = "anthropic",
        ["claude-fable-5-2"] = "anthropic",
        ["claude-fable-5-1"] = "anthropic",
        ["claude-opus-5"] = "anthropic",
        ["claude-sonnet-5-5"] = "anthropic",
        ["claude-sonnet-5"] = "anthropic",
        ["claude-haiku-5-5"] = "anthropic",
        ["claude-haiku-4-5"] = "anthropic",
        ["gpt-6.1-sol"] = "openai-codex",
        ["gpt-6-astra"] = "openai-codex",
    };

    public static IReadOnlyDictionary<string, string> Catalog => ByModel;

    public static string[] KnownModels => [.. ByModel.Keys];

    public static string[] ModelsOf(string provider) => [.. ByModel.Where(entry => entry.Value == provider).Select(entry => entry.Key)];

    // The provider a task runs on: its own model's (data.runModel) when the catalog lists it, else its agent's.
    public static string OfTask(string? taskData, string agentProvider)
    {
        var model = RunModels.ModelIn(taskData);

        return model is not null && ByModel.TryGetValue(model, out var provider) ? provider : agentProvider;
    }
}
