using System.Text.RegularExpressions;

namespace PowerLoom.Features.Agents.ToolCalls;

// Error text of a tool call can quote what the tool saw: a header, a URL with a sign-in, a connection string. The same kinds the runner scrubs before it
// sends (the runner's scrubSecrets), applied again here so no client can store one.
public static partial class SecretScrubber
{
    public const string Marker = "[secret removed]";

    private const string SecretName = @"[A-Za-z0-9_.-]*(?:token|secret|passw(?:or)?d|apikey|[_-]key|_pat(?![A-Za-z])|\bpat(?![A-Za-z]))[A-Za-z0-9_]*";

    private const string UpperSecretName = @"\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|_KEY|_PAT)[A-Z0-9_]*";

    public static string Scrub(string text) => Patterns.Aggregate(text, (scrubbed, pattern) => pattern.Replace(scrubbed, Marker));

    private static readonly Regex[] Patterns =
    [
        PrivateKey(),
        ConnectionString(),
        GitHubToken(),
        ApiKeyPrefix(),
        AwsKey(),
        SlackToken(),
        Jwt(),
        BearerHeader(),
        BasicHeader(),
        UrlWithSignIn(),
        new Regex(SecretName + @"[""']?\s*[:=]\s*[""'][^""'\s]{12,}[""']", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)),
        new Regex(UpperSecretName + @"\s*=\s*[A-Za-z0-9_\-./+=]{12,}", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)),
    ];

    [GeneratedRegex(@"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex PrivateKey();

    [GeneratedRegex(@"\b(?:Password|Pwd|AccountKey|SharedAccessKey|SharedAccessSignature)\s*=\s*[^;\s'""]{4,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, 1000)]
    private static partial Regex ConnectionString();

    [GeneratedRegex(@"\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex GitHubToken();

    [GeneratedRegex(@"\bsk-[A-Za-z0-9_-]{20,}", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex ApiKeyPrefix();

    [GeneratedRegex(@"\bAKIA[0-9A-Z]{16}\b", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex AwsKey();

    [GeneratedRegex(@"\bxox[abprs]-[A-Za-z0-9-]{10,}", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex SlackToken();

    [GeneratedRegex(@"\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]*", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex Jwt();

    [GeneratedRegex(@"\bBearer\s+[A-Za-z0-9._~+/=-]{24,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, 1000)]
    private static partial Regex BearerHeader();

    [GeneratedRegex(@"\bBasic\s+[A-Za-z0-9+/]{16,}={0,2}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, 1000)]
    private static partial Regex BasicHeader();

    [GeneratedRegex(@"\b[a-z][a-z0-9+.-]*://[^\s/:@'""]+:[^\s/@'""]+@", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, 1000)]
    private static partial Regex UrlWithSignIn();
}
