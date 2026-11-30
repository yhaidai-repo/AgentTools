using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.MailIntegration.Features.LinkJobs.Models;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.MailIntegration.Features.LinkJobs;

// Configuration → Sync → Mail sync (its PBIs part, with Azure DevOps): the vault's one link job.
public static class LinkJobEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/mail/link-job")]
    public static async Task<Ok<LinkJobSummary>> Get(string vault, [FromServices] LinkJobSettings jobs, CancellationToken cancellation)
    {
        return TypedResults.Ok(await jobs.SummaryAsync(vault, cancellation));
    }

    [WolverinePut("/api/vaults/{vault}/mail/link-job")]
    public static async Task<Results<Ok<LinkJobSummary>, ProblemHttpResult>> Save(string vault, SaveLinkJobRequest request, [FromServices] LinkJobSettings jobs, CancellationToken cancellation)
    {
        return (await jobs.SaveAsync(vault, request, cancellation)).ToResult();
    }
}
