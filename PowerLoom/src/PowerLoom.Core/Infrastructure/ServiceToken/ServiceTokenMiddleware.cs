using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace PowerLoom.Infrastructure.ServiceToken;

// Writes (any method but GET, HEAD and OPTIONS) are accepted only from PowerLoom's own callers, which send the service token as
// `Authorization: Bearer <token>`. Reads, /health and the OAuth return pages (GET) stay open, except the reads of private data
// (TokenOnlyReads).
public sealed class ServiceTokenMiddleware
{
    private const string Scheme = "Bearer ";

    private static readonly string[] SafeMethods = [HttpMethods.Get, HttpMethods.Head, HttpMethods.Options];

    // Other people's mail: the received problem reports and their files.
    private static readonly PathString[] TokenOnlyReads = ["/api/problem-reports/received"];

    private readonly RequestDelegate _next;
    private readonly bool _enforce;
    private readonly ILogger<ServiceTokenMiddleware> _logger;
    private readonly byte[] _expectedHash;

    public ServiceTokenMiddleware(RequestDelegate next, IOptions<ServiceTokenOptions> options, ILogger<ServiceTokenMiddleware> logger)
    {
        _next = next;
        _enforce = options.Value.Enforce;
        _logger = logger;
        _expectedHash = HashOf(options.Value.Value);

        WarnAboutState(options.Value, logger);
    }

    public Task InvokeAsync(HttpContext context)
    {
        return IsAllowed(context.Request) ? _next(context) : RefuseAsync(context);
    }

    private bool IsAllowed(HttpRequest request)
    {
        return !_enforce || IsOpen(request) || HasExpectedToken(request);
    }

    // A preflight (OPTIONS) carries no Authorization and reads nothing.
    private static bool IsOpen(HttpRequest request)
    {
        if (HttpMethods.IsOptions(request.Method))
        {
            return true;
        }

        return SafeMethods.Contains(request.Method, StringComparer.OrdinalIgnoreCase) && !IsTokenOnlyRead(request.Path);
    }

    private static bool IsTokenOnlyRead(PathString path)
    {
        return TokenOnlyReads.Any(prefix => path.StartsWithSegments(prefix));
    }

    private bool HasExpectedToken(HttpRequest request)
    {
        var header = request.Headers[HeaderNames.Authorization].ToString();

        if (_expectedHash.Length == 0 || !header.StartsWith(Scheme, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return CryptographicOperations.FixedTimeEquals(HashOf(header[Scheme.Length..].Trim()), _expectedHash);
    }

    // Hashing first makes the comparison constant-time whatever the lengths.
    private static byte[] HashOf(string value)
    {
        return value.Length == 0 ? [] : SHA256.HashData(Encoding.UTF8.GetBytes(value));
    }

    private Task RefuseAsync(HttpContext context)
    {
        _logger.LogWarning("Refused {Method} {Path}: no valid service token.", context.Request.Method, context.Request.Path);
        context.Response.Headers[HeaderNames.WWWAuthenticate] = "Bearer";

        return Results.Problem(
            statusCode: StatusCodes.Status401Unauthorized,
            title: "Service token required",
            detail: "This request needs PowerLoom's service token as 'Authorization: Bearer <token>' (POWERLOOM_SERVICE_TOKEN in .env).").ExecuteAsync(context);
    }

    private static void WarnAboutState(ServiceTokenOptions options, ILogger logger)
    {
        if (!options.Enforce)
        {
            logger.LogWarning("The service token is not enforced (ServiceToken:Enforce is off): every write is accepted.");

            return;
        }

        if (string.IsNullOrEmpty(options.Value))
        {
            logger.LogError("The service token is enforced but ServiceToken:Value is empty: every write is refused.");
        }
    }
}
