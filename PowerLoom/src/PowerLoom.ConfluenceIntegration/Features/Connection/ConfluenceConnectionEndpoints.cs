using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Common.Extensions;
using PowerLoom.ConfluenceIntegration.Features.Connection.Models;
using PowerLoom.ConfluenceIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;
using Wolverine.Http;

namespace PowerLoom.ConfluenceIntegration.Features.Connection;

// Configuration → Integrations → Confluence: the vault's switch and fields, and the connection test.
public static class ConfluenceConnectionEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/confluence/connection")]
    public static async Task<Results<Ok<SavedConfluence>, ProblemHttpResult>> Save(string vault, SaveConfluenceRequest request, ConfluenceSettingsStore store, CancellationToken cancellation)
    {
        var settings = new ConfluenceSettings { Enabled = request.Enabled, Site = request.Site.Trim(), Email = request.Email.Trim(), ApiToken = await TokenOfAsync(vault, request.Site, request.ApiToken, store, cancellation) };
        var problem = settings.Enabled ? settings.ProblemOf(vault) : null;

        if (problem is not null)
            return Problem.Invalid(problem).ToProblemResult();

        await store.SaveAsync(vault, settings, cancellation);

        return TypedResults.Ok(new SavedConfluence(settings.Enabled));
    }

    [WolverinePost("/api/vaults/{vault}/confluence/connection/test")]
    public static async Task<Ok<ConfluenceCheck>> Test(string vault, TestConfluenceRequest request, ConfluenceSettingsStore store, ConfluenceConnectionChecker checker, CancellationToken cancellation)
    {
        var settings = new ConfluenceSettings { Site = request.Site.Trim(), Email = request.Email.Trim(), ApiToken = await TokenOfAsync(vault, request.Site, request.ApiToken, store, cancellation) };

        return TypedResults.Ok(await checker.CheckAsync(settings, cancellation));
    }

    // The form's token, or the one that applies to the vault when the field is empty and the form names its site: a saved token never goes to another site.
    private static async Task<string> TokenOfAsync(string vault, string site, string? given, ConfluenceSettingsStore store, CancellationToken cancellation)
    {
        if (!string.IsNullOrWhiteSpace(given))
            return given.Trim();

        var effective = await store.ReadEffectiveAsync(vault, cancellation);

        return effective.Site.IsSameUrlAs(site) ? effective.ApiToken : "";
    }
}
