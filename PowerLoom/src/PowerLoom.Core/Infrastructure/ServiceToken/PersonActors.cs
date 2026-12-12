using Microsoft.Extensions.Options;
using PowerLoom.Features.Docs.Facts;

namespace PowerLoom.Infrastructure.ServiceToken;

// Every caller of the API holds the service token, so the actor header alone proves nothing: a caller acts as a person ("human") only
// with the person token as well, which only the person-facing apps hold. Any other actor passes through; a "human" without the
// token is no actor, so the guards and the mail replies refuse it. While no person token is configured the header is trusted (rollout).
public sealed class PersonActors(IOptions<ServiceTokenOptions> options)
{
    public const string TokenHeader = "X-PowerLoom-Person-Token";

    private readonly byte[] _expectedHash = TokenHash.Of(options.Value.PersonValue);

    public string? Resolve(string? actor, string? personToken)
    {
        if (string.IsNullOrEmpty(actor))
        {
            return null;
        }

        return IsVerified(actor, personToken) ? actor : null;
    }

    private bool IsVerified(string actor, string? personToken)
    {
        return actor != FactProposalGuard.Person || _expectedHash.Length == 0 || TokenHash.Matches(personToken?.Trim() ?? "", _expectedHash);
    }
}
