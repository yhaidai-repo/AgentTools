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

    private const string ApprovalField = "approval";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static bool IsApproval(string? value) => value is Ask or Auto;

    /// <summary>Whether a task's data holds a run config that approves automatically; with none, or any other, its runs ask.</summary>
    public static bool IsAuto(string? data)
    {
        if (!ItemData.Has(data, Key))
            return false;

        using var document = JsonDocument.Parse(data!);

        var config = document.RootElement.GetProperty(Key);

        return config.ValueKind == JsonValueKind.Object && ItemData.StringOf(config.GetRawText(), ApprovalField) == Auto;
    }

    public static string? ProblemOf(RunConfig config)
    {
        if (config.Approval is not null && !IsApproval(config.Approval))
            return $"Run config approval \"{config.Approval}\" isn't \"{Ask}\" or \"{Auto}\".";

        if (config.CreateTasks?.Any(string.IsNullOrWhiteSpace) == true)
            return "Run config createTasks names a task type with no name.";

        if (config.MustHandOff?.Any(string.IsNullOrWhiteSpace) == true)
            return "Run config mustHandOff names a task type with no name.";

        return config.Loop is { Round: < 1 } or { Max: < 1 } ? "Run config loop needs a round and a maximum of at least 1." : null;
    }

    // The config as JSON with the fields it leaves out omitted, so a reader's defaults apply to them; as an element it can
    // go into any data dictionary whatever that dictionary's own serializer options are.
    public static JsonElement ToElement(RunConfig config) => JsonSerializer.SerializeToElement(Normalized(config), Json);

    private static RunConfig Normalized(RunConfig config) => config with { CreateTasks = Trimmed(config.CreateTasks), MustHandOff = Trimmed(config.MustHandOff) };

    private static List<string>? Trimmed(List<string>? types) => types?.Select(type => type.Trim()).Distinct(StringComparer.Ordinal).ToList();
}
