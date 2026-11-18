using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.CodeRules.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Docs.CodeRules;

// Better Review's commit adds what a review learned to the vault's code rules (`code-rules/<repo>.md`, `code-rules/global.md`); a chat adds, updates,
// retires and promotes them with the same writers.
public static class CodeRulesEndpoint
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/code-rules/append")]
    public static async Task<Results<Ok<AppendedCodeRules>, ProblemHttpResult>> Append(string vault, AppendCodeRulesRequest request, CodeRules rules, CancellationToken cancellation)
    {
        var appended = await rules.AppendAsync(vault, request, cancellation);

        return appended.Ok ? TypedResults.Ok(appended.Value) : appended.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/code-rules/add")]
    public static async Task<Results<Ok<ChangedCodeRule>, ProblemHttpResult>> Add(string vault, AddCodeRuleRequest request, CodeRules rules, CancellationToken cancellation)
    {
        var added = await rules.AddAsync(vault, request, cancellation);

        return added.Ok ? TypedResults.Ok(added.Value) : added.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/code-rules/update")]
    public static async Task<Results<Ok<ChangedCodeRule>, ProblemHttpResult>> Update(string vault, UpdateCodeRuleRequest request, CodeRuleEditor editor, CancellationToken cancellation)
    {
        var updated = await editor.UpdateAsync(vault, request, cancellation);

        return updated.Ok ? TypedResults.Ok(updated.Value) : updated.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/code-rules/retire")]
    public static async Task<Results<Ok<ChangedCodeRule>, ProblemHttpResult>> Retire(string vault, RetireCodeRuleRequest request, CodeRuleEditor editor, CancellationToken cancellation)
    {
        var retired = await editor.RetireAsync(vault, request, cancellation);

        return retired.Ok ? TypedResults.Ok(retired.Value) : retired.Problem.ToProblemResult();
    }

    [WolverinePost("/api/vaults/{vault}/code-rules/promote")]
    public static async Task<Results<Ok<PromotedCodeRules>, ProblemHttpResult>> Promote(string vault, PromoteCodeRulesRequest request, CodeRuleEditor editor, CancellationToken cancellation)
    {
        var promoted = await editor.PromoteAsync(vault, request, cancellation);

        return promoted.Ok ? TypedResults.Ok(promoted.Value) : promoted.Problem.ToProblemResult();
    }
}
