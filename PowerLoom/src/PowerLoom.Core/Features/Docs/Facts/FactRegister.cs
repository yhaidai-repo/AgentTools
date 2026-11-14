using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Infrastructure.VaultScan;
using PowerLoom.Infrastructure.VaultScan.Models;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Docs.Facts;

// The vault review's own changes to a project's facts (stage 2 calls them): mark a fact Stale with the reason, or give a fact
// that still holds a new re-check date. Read and written back under the register's lock, which VaultCapture's adds and
// the closing of a record take too.
public sealed class FactRegister(VaultFiles files, FactRecheckDates dates)
{
    public Task<Outcome<ChangedFact>> MarkStaleAsync(string vault, string path, string id, string reason, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(reason))
            return Task.FromResult(Outcome<ChangedFact>.Failure(Problem.Invalid("A stale fact needs the reason it no longer holds.")));

        return ChangeAsync(vault, path, id, (text, record) => FactRecordEdits.MarkStale(text, record, reason, dates.Today), cancellation);
    }

    // `days` is the new period; the vault's period when left out.
    public async Task<Outcome<ChangedFact>> RedateAsync(string vault, string path, string id, int? days, CancellationToken cancellation)
    {
        var recheckAfter = await dates.AfterAsync(vault, days, cancellation);

        if (!recheckAfter.Ok)
            return Outcome<ChangedFact>.Failure(recheckAfter.Problem);

        return await ChangeAsync(vault, path, id, (text, record) => FactRecordEdits.Redate(text, record, recheckAfter.Value.RecheckAfter, recheckAfter.Value.Today), cancellation);
    }

    private async Task<Outcome<ChangedFact>> ChangeAsync(string vault, string path, string id, Func<string, MaintenanceRecord, string> edit, CancellationToken cancellation)
    {
        var parsed = VaultPath.Parse(path);

        if (!parsed.Ok)
            return Outcome<ChangedFact>.Failure(parsed.Problem);

        if (MaintenanceRecords.RegisterKindOf(path) != MaintenanceRecords.Facts || !files.Exists(vault, path))
            return NotLive(path, id);

        using var held = await files.LockAsync(vault, path, cancellation);

        if (held is null)
            return Outcome<ChangedFact>.Failure(Problem.Conflict($"{path} is being written by another process: try again in a moment."));

        return await ChangeHeldAsync(vault, path, id, edit, cancellation);
    }

    private async Task<Outcome<ChangedFact>> ChangeHeldAsync(string vault, string path, string id, Func<string, MaintenanceRecord, string> edit, CancellationToken cancellation)
    {
        var text = await files.ReadTextAsync(vault, path, cancellation);
        var record = text is null ? null : MaintenanceRecords.Of(path, text).FirstOrDefault(candidate => candidate.Id == id && candidate.IsOpen);

        if (record is null)
            return NotLive(path, id);

        var updated = edit(text!, record);

        await files.WriteTextAsync(vault, path, updated, cancellation);

        var changed = RegisterRecords.Parse(updated).First(candidate => candidate.Id == id);

        return Outcome<ChangedFact>.Success(new ChangedFact(path, id, changed.Status, changed.RecheckAfter ?? ""));
    }

    private static Outcome<ChangedFact> NotLive(string path, string id) =>
        Outcome<ChangedFact>.Failure(Problem.NotFound($"{path} has no current or stale fact {id} (vault_registers lists them)."));
}
