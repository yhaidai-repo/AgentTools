using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.ToolCalls.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Agents.ToolCalls;

// The record of a run's tool calls. A run's batch replaces what an earlier send of the same run left, so a retry never counts a call twice; only a
// run that exists, in the vault it belongs to, can have its record written or replaced.
public sealed class RunToolCallStore(PowerLoomDbContext db)
{
    public async Task<Outcome<ToolCallsSaved>> ReplaceAsync(long runId, SaveToolCallsRequest request, CancellationToken cancellation)
    {
        var problem = ProblemWith(request) ?? await RunProblemAsync(runId, request.Vault!, cancellation);

        if (problem is not null)
            return Outcome<ToolCallsSaved>.Failure(problem);

        var rows = request.Calls!.Select(call => RowOf(runId, request, call)).ToList();

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await db.RunToolCalls.Where(row => row.RunId == runId).ExecuteDeleteAsync(cancellation);
        db.RunToolCalls.AddRange(rows);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return Outcome<ToolCallsSaved>.Success(new ToolCallsSaved(rows.Count));
    }

    private static Problem? ProblemWith(SaveToolCallsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Vault) || string.IsNullOrWhiteSpace(request.AgentId))
            return Problem.Invalid("A vault and an agent id are needed.");

        if (request.Calls is null)
            return Problem.Invalid("The calls are missing.");

        if (request.Calls.Count > RunToolCallRules.MaxCallsPerRun)
            return Problem.Invalid($"At most {RunToolCallRules.MaxCallsPerRun} calls per run.");

        return request.Calls.Any(call => string.IsNullOrWhiteSpace(call.Tool) || call.Tool.Length > RunToolCallRules.MaxToolNameChars) ? Problem.Invalid("Every call needs a tool name of at most 200 characters.") : null;
    }

    // The run must exist and belong to the vault sent (through its task or PBI; a run linked to neither has no vault to compare), and a record a
    // run already has must be of that vault too.
    private async Task<Problem?> RunProblemAsync(long runId, string vault, CancellationToken cancellation)
    {
        var run = await db.AgentRuns.Where(candidate => candidate.Id == runId).Select(candidate => new { candidate.ItemId, candidate.PbiId }).SingleOrDefaultAsync(cancellation);

        if (run is null)
            return Problem.NotFound($"There is no run {runId}.");

        var runVault = await VaultOfAsync(run.ItemId, run.PbiId, cancellation);

        if (runVault is not null && runVault != vault)
            return Problem.Conflict($"Run {runId} belongs to another vault than {vault}.");

        return await db.RunToolCalls.AnyAsync(row => row.RunId == runId && row.Vault != vault, cancellation) ? Problem.Conflict($"Run {runId} has a record in another vault than {vault}.") : null;
    }

    private async Task<string?> VaultOfAsync(string? itemId, int? pbiId, CancellationToken cancellation)
    {
        if (itemId is not null)
            return await db.LocalItems.Where(item => item.Id == itemId).Select(item => item.Vault).SingleOrDefaultAsync(cancellation);

        return pbiId is null ? null : await db.WorkItems.Where(item => item.AdoId == pbiId).Select(item => item.Vault).SingleOrDefaultAsync(cancellation);
    }

    private static RunToolCall RowOf(long runId, SaveToolCallsRequest request, ToolCallEntry call) => new()
    {
        Vault = request.Vault!,
        AgentId = request.AgentId!.Trim(),
        RunId = runId,
        Tool = call.Tool!.Trim(),
        Ok = call.Ok,
        DurationMs = Math.Max(0, call.DurationMs),
        Error = call.Ok ? null : ShortError(call.Error),
        CalledAt = (call.At ?? DateTimeOffset.UtcNow).UtcDateTime,
    };

    // Scrubbed of anything that looks like a secret before it is cut, so a cut never leaves half of one.
    private static string? ShortError(string? error)
    {
        var text = error is null ? null : SecretScrubber.Scrub(error).Trim();

        if (string.IsNullOrEmpty(text))
            return null;

        return text.Length > RunToolCallRules.MaxErrorChars ? text[..RunToolCallRules.MaxErrorChars] : text;
    }
}
