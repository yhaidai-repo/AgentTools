using PowerLoom.GoogleDriveIntegration.Client.Models;

namespace PowerLoom.GoogleDriveIntegration.Client;

// Turns Google's JSON error into a plain sentence for the user, never the raw body.
public static class GoogleErrorReader
{
    private const int LongestMessage = 160;

    private static readonly string[] SafeActivationHosts = ["console.developers.google.com", "console.cloud.google.com"];
    private static readonly string[] ApiOffReasons = ["SERVICE_DISABLED", "accessNotConfigured"];
    private static readonly string[] MissingScopeReasons = ["insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"];
    private static readonly string[] SignInExpiredReasons = ["invalid_grant", "authError"];
    private static readonly string[] BusyReasons = ["rateLimitExceeded", "userRateLimitExceeded", "RATE_LIMIT_EXCEEDED", "RESOURCE_EXHAUSTED"];

    public static GoogleErrorAnswer Read(int status, string body, Uri? requested)
    {
        var parsed = ParsedError.From(body);
        var api = GoogleApiName.Of(requested);

        if (parsed.HasAny(ApiOffReasons))
            return new GoogleErrorAnswer($"{api.Full} is off in your Google Cloud project. Enable it, then try again.", SafeActivationUrl(parsed.ActivationUrl));

        if (parsed.HasAny(MissingScopeReasons))
            return new GoogleErrorAnswer($"Google didn't allow this. Sign in with Google again and allow {api.Short}.", null);

        if (status == 401 || parsed.HasAny(SignInExpiredReasons))
            return new GoogleErrorAnswer("The Google sign-in expired. Sign in again.", null);

        if (status == 429 || parsed.HasAny(BusyReasons))
            return new GoogleErrorAnswer("Google is busy. Try again in a minute.", null);

        return new GoogleErrorAnswer(OtherRefusal(status, parsed.Message), null);
    }

    private static string OtherRefusal(int status, string? message)
    {
        if (string.IsNullOrWhiteSpace(message))
            return $"Google answered {status} and gave no reason.";

        return $"Google answered {status}: {Trimmed(message)}";
    }

    private static string Trimmed(string message)
    {
        var oneLine = string.Join(' ', message.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

        if (oneLine.Length <= LongestMessage)
            return oneLine;

        var cut = oneLine[..LongestMessage];
        var lastSpace = cut.LastIndexOf(' ');
        var whole = lastSpace > 0 ? cut[..lastSpace] : cut;

        return $"{whole.TrimEnd(',', ';', ':', '.')}…";
    }

    private static string? SafeActivationUrl(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return null;

        var isSafe = uri.Scheme == Uri.UriSchemeHttps && SafeActivationHosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase);

        return isSafe ? uri.AbsoluteUri : null;
    }
}
