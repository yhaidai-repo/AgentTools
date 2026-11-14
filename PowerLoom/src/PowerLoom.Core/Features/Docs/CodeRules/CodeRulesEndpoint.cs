using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.CodeRules.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Docs.CodeRules;

// Better Review's commit adds what a review learned to the vault's code rules (`code-rules/<repo>.md`, `code-rules/global.md`).
public static class CodeRulesEndpoint
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/code-rules/append")]
    public static async Task<Results<Ok<AppendedCodeRules>, ProblemHttpResult>> Append(string vault, AppendCodeRulesRequest request, CodeRules rules, CancellationToken cancellation)
    {
        var appended = await rules.AppendAsync(vault, request, cancellation);

        return appended.Ok ? TypedResults.Ok(appended.Value) : appended.Problem.ToProblemResult();
    }
}
