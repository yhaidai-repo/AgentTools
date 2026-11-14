using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Infrastructure.VaultScan;
using PowerLoom.Infrastructure.VaultScan.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.Facts;

// The vault review's own changes to a project's facts: mark a fact Stale with the reason (and its finding), or give a fact that still holds
// a new re-check date. Read and written back under the register's lock, which VaultCapture's adds and the closing of a record take too.
// A change names the status the review read (Current): a fact another run changed meanwhile is a conflict, not a second change.
public sealed class FactRegister(VaultFiles files, FactRecheckDates dates, StaleFactFindings findings, PowerLoomDbContext db)
{
    // The Stale status, the register edit and the finding are one unit: the finding is saved in a transaction that commits only once the
    // register note is written, so a fact is never Stale without a finding, nor has a finding while it is not Stale.
    public async Task<Outcome<ChangedFact>> MarkStaleAsync(string vault, MarkFactStaleRequest request, CancellationToken cancellation)
    {
        var problem = StaleFactFindings.ShapeProblem(request) ?? await findings.ContextProblemAsync(vault, request, cancellation);

        if (problem is not null)
            return Outcome<ChangedFact>.Failure(Problem.Invalid(problem));

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var changed = await ChangeAsync(vault, request.Path, request.Id, request.ExpectedStatus, (text, record) => FactRecordEdits.MarkStale(text, record, request.Reason, dates.Today), record => findings.RaiseAsync(vault, request, record, cancellation), cancellation);

        if (changed.Ok)
            await transaction.CommitAsync(cancellation);

        return changed;
    }

    // `days` is the new period; the vault's period when left out.
    public async Task<Outcome<ChangedFact>> RedateAsync(string vault, RedateFactRequest request, CancellationToken cancellation)
    {
        var recheckAfter = await dates.AfterAsync(vault, request.RecheckDays, cancellation);

        if (!recheckAfter.Ok)
            return Outcome<ChangedFact>.Failure(recheckAfter.Problem);

        return await ChangeAsync(vault, request.Path, request.Id, request.ExpectedStatus, (text, record) => FactRecordEdits.Redate(text, record, recheckAfter.Value.RecheckAfter, recheckAfter.Value.Today), null, cancellation);
    }

    // A Current or Stale fact as the register holds it now, read without the lock (a decision about it, not an edit).
    public async Task<Outcome<LiveFact>> FindAsync(string vault, string path, string id, CancellationToken cancellation)
    {
        var parsed = VaultPath.Parse(path);

        if (!parsed.Ok)
            return Outcome<LiveFact>.Failure(parsed.Problem);

        if (MaintenanceRecords.RegisterKindOf(path) != MaintenanceRecords.Facts || !files.Exists(vault, path))
            return NotLive<LiveFact>(path, id);

        var text = await files.ReadTextAsync(vault, path, cancellation);
        var record = text is null ? null : MaintenanceRecords.Of(path, text).FirstOrDefault(candidate => candidate.Id == id && candidate.IsOpen);

        return record is null ? NotLive<LiveFact>(path, id) : Outcome<LiveFact>.Success(new LiveFact(text!, record));
    }

    private async Task<Outcome<ChangedFact>> ChangeAsync(string vault, string path, string id, string? expectedStatus, Func<string, MaintenanceRecord, string> edit, Func<MaintenanceRecord, Task>? beforeWrite, CancellationToken cancellation)
    {
        var found = await FindAsync(vault, path, id, cancellation);

        if (!found.Ok)
            return Outcome<ChangedFact>.Failure(found.Problem);

        using var held = await files.LockAsync(vault, path, cancellation);

        if (held is null)
            return Outcome<ChangedFact>.Failure(Problem.Conflict($"{path} is being written by another process: try again in a moment."));

        return await ChangeHeldAsync(vault, path, id, expectedStatus, edit, beforeWrite, cancellation);
    }

    // Read again under the lock: the record may have changed since the first look, and the status is checked on this reading.
    private async Task<Outcome<ChangedFact>> ChangeHeldAsync(string vault, string path, string id, string? expectedStatus, Func<string, MaintenanceRecord, string> edit, Func<MaintenanceRecord, Task>? beforeWrite, CancellationToken cancellation)
    {
        var found = await FindAsync(vault, path, id, cancellation);

        if (!found.Ok)
            return Outcome<ChangedFact>.Failure(found.Problem);

        if (expectedStatus is not null && !string.Equals(found.Value.Record.Status, expectedStatus, StringComparison.OrdinalIgnoreCase))
            return Outcome<ChangedFact>.Failure(Problem.Conflict($"{path} fact {id} is {found.Value.Record.Status} now, not {expectedStatus}: it changed since it was read."));

        if (beforeWrite is not null)
            await beforeWrite(found.Value.Record);

        var updated = edit(found.Value.Text, found.Value.Record);

        await files.WriteTextAsync(vault, path, updated, cancellation);

        var changed = RegisterRecords.Parse(updated).First(candidate => candidate.Id == id);

        return Outcome<ChangedFact>.Success(new ChangedFact(path, id, changed.Status, changed.RecheckAfter ?? ""));
    }

    private static Outcome<T> NotLive<T>(string path, string id)
        where T : notnull =>
        Outcome<T>.Failure(Problem.NotFound($"{path} has no current or stale fact {id} (vault_registers lists them)."));
}
