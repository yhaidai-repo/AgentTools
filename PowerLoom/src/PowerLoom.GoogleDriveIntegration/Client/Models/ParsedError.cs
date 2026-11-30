using System.Text.Json;

namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// The parts of a Google error body the user-facing text needs; an empty one when the body isn't Google's JSON error.
public sealed record ParsedError(string? Message, IReadOnlyList<string> Reasons, string? ActivationUrl)
{
    private static readonly ParsedError Empty = new(null, [], null);

    public bool HasAny(IEnumerable<string> reasons) => reasons.Any(reason => Reasons.Contains(reason, StringComparer.OrdinalIgnoreCase));

    public static ParsedError From(string body)
    {
        try
        {
            using var document = JsonDocument.Parse(body);

            return document.RootElement.ValueKind == JsonValueKind.Object ? Of(document.RootElement) : Empty;
        }
        catch (JsonException)
        {
            return Empty;
        }
    }

    // The API's error is an object; the token endpoint's is a string (invalid_grant) with an error_description.
    private static ParsedError Of(JsonElement root)
    {
        if (!root.TryGetProperty("error", out var error))
            return Empty;

        return error.ValueKind switch
        {
            JsonValueKind.Object => OfObject(error),
            JsonValueKind.String => new ParsedError(Text(root, "error_description"), [error.GetString()!], null),
            _ => Empty,
        };
    }

    private static ParsedError OfObject(JsonElement error)
    {
        var details = Items(error, "details");
        var reasons = Items(error, "errors").Concat(details).Select(item => Text(item, "reason")).Append(Text(error, "status")).OfType<string>().ToList();
        var activationUrl = details.Select(ActivationUrlOf).FirstOrDefault(url => url is not null);

        return new ParsedError(Text(error, "message"), reasons, activationUrl);
    }

    private static string? ActivationUrlOf(JsonElement detail)
    {
        return detail.TryGetProperty("metadata", out var metadata) && metadata.ValueKind == JsonValueKind.Object ? Text(metadata, "activationUrl") : null;
    }

    private static List<JsonElement> Items(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var list) || list.ValueKind != JsonValueKind.Array)
            return [];

        return list.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object).ToList();
    }

    private static string? Text(JsonElement parent, string name)
    {
        return parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }
}
