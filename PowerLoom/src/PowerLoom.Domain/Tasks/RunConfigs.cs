using System.Text.Json;
using System.Text.Json.Serialization;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Domain.Tasks;

// The run config a task carries in `data.runConfig`: the values it may hold, the check of a caller's config and its JSON.
public static class RunConfigs
{
    public const string Key = "runConfig";
    public const string Ask = "ask";
    public const string Auto = "auto";
    public const string NextStepAgent = "agent";
    public const string NextStepFlow = "flow";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static bool IsApproval(string? value) => value is Ask or Auto;

    public static string? ProblemOf(RunConfig config)
    {
        if (config.Approval is not null && !IsApproval(config.Approval))
            return $"Run config approval \"{config.Approval}\" isn't \"{Ask}\" or \"{Auto}\".";

        if (config.NextStep is not (null or NextStepAgent or NextStepFlow))
            return $"Run config nextStep \"{config.NextStep}\" isn't \"{NextStepAgent}\" or \"{NextStepFlow}\".";

        return config.CreateTasks?.Any(string.IsNullOrWhiteSpace) == true ? "Run config createTasks names a task type with no name." : null;
    }

    // The config as JSON with the fields it leaves out omitted, so a reader's defaults apply to them; as an element it can
    // go into any data dictionary whatever that dictionary's own serializer options are.
    public static JsonElement ToElement(RunConfig config) => JsonSerializer.SerializeToElement(Normalized(config), Json);

    private static RunConfig Normalized(RunConfig config) => config with { CreateTasks = config.CreateTasks?.Select(type => type.Trim()).Distinct(StringComparer.Ordinal).ToList() };
}
