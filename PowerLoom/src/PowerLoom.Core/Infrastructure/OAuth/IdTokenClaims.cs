using System.Text;
using System.Text.Json;

namespace PowerLoom.Infrastructure.OAuth;

// A claim of a sign-in's ID token (scopes openid email), read only to show the account on a page, so the token's signature is not checked.
// A token that is not three parts with a JSON payload throws FormatException or JsonException: callers decide what that means.
public static class IdTokenClaims
{
    public static string? Claim(string? idToken, string name)
    {
        var payload = idToken?.Split('.').ElementAtOrDefault(1);

        if (string.IsNullOrEmpty(payload))
            return null;

        using var claims = JsonDocument.Parse(Encoding.UTF8.GetString(Base64Url.Decode(payload)));

        return claims.RootElement.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString()) ? value.GetString() : null;
    }
}
