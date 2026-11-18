using System.Collections;
using System.Reflection;
using System.Text.Json;
using PowerLoom.Contracts;

namespace PowerLoom.Features.Agents.RunOutputs;

public static class OutputPayloads
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly NullabilityInfoContext Nullability = new();

    // A payload that doesn't fit the kind's model, or leaves out something it needs, is the runner's mistake, reported as a refusal.
    public static Outcome<T> Read<T>(JsonElement payload, string kind)
        where T : notnull
    {
        try
        {
            var value = payload.Deserialize<T>(Json);
            var missing = value is null ? "the content" : MissingField(value, "");

            return missing is null ? Outcome<T>.Success(value!) : Outcome<T>.Failure(Problem.Invalid($"The {kind} output has no {missing}."));
        }
        catch (JsonException error)
        {
            return Outcome<T>.Failure(Problem.Invalid($"The {kind} output is not valid: {error.Message}"));
        }
    }

    public static string Raw(JsonElement element) => element.GetRawText();

    // The first property that must hold something (a non-nullable reference or a JSON value) and doesn't, nested records included.
    private static string? MissingField(object value, string path)
    {
        var properties = value.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(property => property.GetIndexParameters().Length == 0);

        return properties.Select(property => MissingProperty(property, value, path)).FirstOrDefault(missing => missing is not null);
    }

    private static string? MissingProperty(PropertyInfo property, object owner, string path)
    {
        var found = property.GetValue(owner);
        var name = $"{path}{JsonNamingPolicy.CamelCase.ConvertName(property.Name)}";

        return found switch
        {
            null => IsRequired(property) ? name : null,
            JsonElement element => element.ValueKind == JsonValueKind.Undefined ? name : null,
            string => null,
            IEnumerable items => items.Cast<object?>().Select((item, index) => IsModel(item) ? MissingField(item!, $"{name}[{index}].") : null).FirstOrDefault(missing => missing is not null),
            _ => IsModel(found) ? MissingField(found, $"{name}.") : null,
        };
    }

    private static bool IsModel(object? value) => value?.GetType().Namespace?.StartsWith("PowerLoom.Features") == true;

    private static bool IsRequired(PropertyInfo property) => Nullability.Create(property).ReadState == NullabilityState.NotNull;
}
