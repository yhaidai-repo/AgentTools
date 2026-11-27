using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Http;
using PowerLoom.MailIntegration.Features.Trusted.Models;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.Trusted;

// Settings → Mail, for the whole PowerLoom: the trusted addresses and the report address from .env.
public static class TrustedAddressesEndpoints
{
    [WolverineGet("/api/mail/trusted")]
    public static Task<TrustedAddressesSummary> Get([FromServices] TrustedAddresses trusted, CancellationToken cancellation) => trusted.SummaryAsync(cancellation);

    [WolverinePut("/api/mail/trusted")]
    public static async Task<Results<Ok<TrustedAddressesSummary>, ProblemHttpResult>> Save(SaveTrustedAddressesRequest request, [FromServices] TrustedAddresses trusted, CancellationToken cancellation)
    {
        return (await trusted.SaveAsync(request, cancellation)).ToResult();
    }
}
