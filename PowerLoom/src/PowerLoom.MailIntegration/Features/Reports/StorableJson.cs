using System.Text.Json;

namespace PowerLoom.MailIntegration.Features.Reports;

// Whether Postgres takes a JSON value into a jsonb column: it refuses a NUL character, half of a surrogate pair and a
// number past its range, which would fail the save instead of telling the caller.
public static class StorableJson
{
    public static bool IsStorable(JsonElement element)
    {
        try
        {
            return AllStorable(element);
        }
        catch (InvalidOperationException)
        {
            // Reading a string with half of a surrogate pair throws.
            return false;
        }
    }

    private static bool AllStorable(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Object => element.EnumerateObject().All(property => IsStorableText(property.Name) && AllStorable(property.Value)),
        JsonValueKind.Array => element.EnumerateArray().All(AllStorable),
        JsonValueKind.String => IsStorableText(element.GetString()!),
        JsonValueKind.Number => element.TryGetDouble(out var number) && double.IsFinite(number),
        _ => true,
    };

    private static bool IsStorableText(string text) => !text.Contains('\0');
}
