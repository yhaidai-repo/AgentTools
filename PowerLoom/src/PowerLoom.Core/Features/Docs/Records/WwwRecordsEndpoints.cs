using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Docs.Records;

// A What-went-wrong record from a chat or the web (www_create): stored here, then appended to the vault's www-log.md
// (user decision 2026-10-26: PowerLoom's own tables are written through its API only).
public static class WwwRecordsEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/www-records")]
    public static async Task<Results<Ok<CreatedWwwRecord>, ProblemHttpResult>> Post(string vault, CreateWwwRecordRequest request, WwwRecords records, CancellationToken cancellation)
    {
        return (await records.AddAsync(vault, request, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/www-records/update")]
    public static async Task<Results<Ok<UpdatedWwwRecord>, ProblemHttpResult>> Update(string vault, UpdateWwwRecordRequest request, WwwRecordUpdates updates, CancellationToken cancellation)
    {
        return (await updates.UpdateAsync(vault, request, cancellation)).ToResult();
    }
}
