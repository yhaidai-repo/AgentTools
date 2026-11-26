using System.Net;

namespace PowerLoom.AdoIntegration.Client;

// Azure DevOps refused or answered with something other than JSON (a bad or expired token shows an HTML sign-in page).
public sealed class AdoRequestException(int status, string message) : Exception(message)
{
    private const int Unreachable = 0;

    public int Status { get; } = status;

    // Worth asking again later, or nothing to find; a refused token or request is neither.
    public bool IsNotFoundOrTransient => Status is Unreachable or (int)HttpStatusCode.NotFound || AdoRetryPolicy.IsTransient((HttpStatusCode)Status);
}
