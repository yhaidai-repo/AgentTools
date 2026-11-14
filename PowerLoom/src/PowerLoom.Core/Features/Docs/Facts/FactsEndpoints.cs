using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Docs.Facts;

// Facts of a vault's projects: the proposal an agent or a chat makes (the user confirms it as a question), the vault review's
// Stale and re-date changes, and the vault's default re-check period.
public static class FactsEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/fact-proposals")]
    public static async Task<Results<Ok<ProposedFact>, ProblemHttpResult>> Propose(string vault, ProposeFactRequest request, FactProposals proposals, CancellationToken cancellation) =>
        (await proposals.ProposeAsync(vault, request, cancellation)).ToResult();

    // The vault review's own changes (stage 2): the only writer of a fact's Stale status and re-check date, so every edit is made here, under the register's lock.
    [WolverinePost("/api/vaults/{vault}/facts/stale")]
    public static async Task<Results<Ok<ChangedFact>, ProblemHttpResult>> MarkStale(string vault, MarkFactStaleRequest request, FactRegister facts, CancellationToken cancellation) =>
        (await facts.MarkStaleAsync(vault, request.Path, request.Id, request.Reason, cancellation)).ToResult();

    [WolverinePost("/api/vaults/{vault}/facts/redate")]
    public static async Task<Results<Ok<ChangedFact>, ProblemHttpResult>> Redate(string vault, RedateFactRequest request, FactRegister facts, CancellationToken cancellation) =>
        (await facts.RedateAsync(vault, request.Path, request.Id, request.RecheckDays, cancellation)).ToResult();

    [WolverineGet("/api/vaults/{vault}/fact-settings")]
    public static Task<FactSettings> GetSettings(string vault, FactSettingsStore store, CancellationToken cancellation) => store.ReadAsync(vault, cancellation);

    [WolverinePut("/api/vaults/{vault}/fact-settings")]
    public static async Task<Results<Ok<FactSettings>, ProblemHttpResult>> PutSettings(string vault, FactSettings settings, FactSettingsStore store, CancellationToken cancellation)
    {
        var problem = FactPeriod.ProblemOf(settings.RecheckDays);

        if (problem is not null)
            return Problem.Invalid(problem).ToProblemResult();

        await store.SaveAsync(vault, settings, cancellation);

        return TypedResults.Ok(settings);
    }
}
