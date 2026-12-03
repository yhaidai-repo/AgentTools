using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.TestCases.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Docs.TestCases;

// Autotest's commit saves a run's cases and results to the vault's test cases (`test-cases/<folder>/<feature>.md`); a chat or the web adds,
// updates and retires them with the same writers.
public static class TestCasesEndpoint
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/test-cases/save")]
    public static async Task<Results<Ok<SavedTestCases>, ProblemHttpResult>> Save(string vault, SaveTestCasesRequest request, TestCases cases, CancellationToken cancellation)
    {
        return (await cases.SaveAsync(vault, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/test-cases/add")]
    public static async Task<Results<Ok<ChangedTestCase>, ProblemHttpResult>> Add(string vault, AddTestCaseRequest request, TestCases cases, CancellationToken cancellation)
    {
        return (await cases.AddAsync(vault, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/test-cases/update")]
    public static async Task<Results<Ok<ChangedTestCase>, ProblemHttpResult>> Update(string vault, UpdateTestCaseRequest request, TestCaseEditor editor, CancellationToken cancellation)
    {
        return (await editor.UpdateAsync(vault, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/test-cases/retire")]
    public static async Task<Results<Ok<ChangedTestCase>, ProblemHttpResult>> Retire(string vault, RetireTestCaseRequest request, TestCaseEditor editor, CancellationToken cancellation)
    {
        return (await editor.RetireAsync(vault, request, cancellation)).ToResult();
    }
}
