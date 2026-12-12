using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace PowerLoom.Infrastructure.ServiceToken;

// Writes (any method but GET, HEAD and OPTIONS) are accepted only from PowerLoom's own callers, which send the service token as
// `Authorization: Bearer <token>`. Reads, /health and the OAuth return pages (GET) stay open.
public sealed class ServiceTokenMiddleware
{
    private const string Scheme = "Bearer ";

    private static readonly string[] SafeMethods = [HttpMethods.Get, HttpMethods.Head, HttpMethods.Options];

    private readonly RequestDelegate _next;
    private readonly bool _enforce;
    private readonly ILogger<ServiceTokenMiddleware> _logger;
    private readonly byte[] _expectedHash;

    public ServiceTokenMiddleware(RequestDelegate next, IOptions<ServiceTokenOptions> options, ILogger<ServiceTokenMiddleware> logger)
    {
        _next = next;
        _enforce = options.Value.Enforce;
        _logger = logger;
        _expectedHash = TokenHash.Of(options.Value.Value);

        WarnAboutState(options.Value, logger);
    }

    public Task InvokeAsync(HttpContext context)
    {
        return IsAllowed(context.Request) ? _next(context) : RefuseAsync(context);
    }

    private bool IsAllowed(HttpRequest request)
    {
        return !_enforce || SafeMethods.Contains(request.Method, StringComparer.OrdinalIgnoreCase) || HasExpectedToken(request);
    }

    private bool HasExpectedToken(HttpRequest request)
    {
        var header = request.Headers[HeaderNames.Authorization].ToString();

        if (!header.StartsWith(Scheme, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return TokenHash.Matches(header[Scheme.Length..].Trim(), _expectedHash);
    }

    private Task RefuseAsync(HttpContext context)
    {
        _logger.LogWarning("Refused {Method} {Path}: no valid service token.", context.Request.Method, context.Request.Path);
        context.Response.Headers[HeaderNames.WWWAuthenticate] = "Bearer";

        return Results.Problem(
            statusCode: StatusCodes.Status401Unauthorized,
            title: "Service token required",
            detail: "Writes need PowerLoom's service token as 'Authorization: Bearer <token>' (POWERLOOM_SERVICE_TOKEN in .env).").ExecuteAsync(context);
    }

    private static void WarnAboutState(ServiceTokenOptions options, ILogger logger)
    {
        if (string.IsNullOrEmpty(options.PersonValue))
        {
            logger.LogWarning("ServiceToken:PersonValue is empty: the X-PowerLoom-Actor header alone decides who acts as a person (POWERLOOM_PERSON_TOKEN in .env).");
        }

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
