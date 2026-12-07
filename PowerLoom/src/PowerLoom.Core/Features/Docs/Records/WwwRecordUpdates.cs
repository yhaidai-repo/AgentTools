using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Infrastructure.VaultScan;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.Records;

// Changes a record of a vault's www-log.md (www_update), read and written back under the log's lock. The caller has checked
// that the vault is one.
public sealed class WwwRecordUpdates(VaultFiles files, PowerLoomDbContext db, TimeProvider clock)
{
    private static readonly string[] Statuses = ["open", "resolved"];

    public async Task<Outcome<UpdatedWwwRecord>> UpdateAsync(string vault, UpdateWwwRecordRequest request, CancellationToken cancellation)
    {
        var problem = ChangeProblem(request) ?? await RecordContextValidation.ProblemAsync(request.Context, vault, db, cancellation);

        if (problem is not null)
            return Outcome<UpdatedWwwRecord>.Failure(Problem.Invalid(problem));

        if (!files.Exists(vault, MaintenanceRecords.WwwLogPath))
            return NotFound(request.Id);

        using var held = await files.LockAsync(vault, MaintenanceRecords.WwwLogPath, cancellation);

        if (held is null)
            return Outcome<UpdatedWwwRecord>.Failure(Problem.Conflict($"{MaintenanceRecords.WwwLogPath} is being written by another process: try again in a moment."));

        return await UpdateHeldAsync(vault, request, cancellation);
    }

    private async Task<Outcome<UpdatedWwwRecord>> UpdateHeldAsync(string vault, UpdateWwwRecordRequest request, CancellationToken cancellation)
    {
        var log = await files.ReadTextAsync(vault, MaintenanceRecords.WwwLogPath, cancellation);
        var record = log is null ? null : MaintenanceRecords.Of(MaintenanceRecords.WwwLogPath, log).FirstOrDefault(candidate => candidate.Id == request.Id);

        if (record is null)
            return NotFound(request.Id);

        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        var updated = WwwLog.Update(log!, record.Text, FieldsOf(request), today);

        await files.WriteTextAsync(vault, MaintenanceRecords.WwwLogPath, WithWorkReference(updated, request, today), cancellation);

        return Outcome<UpdatedWwwRecord>.Success(new UpdatedWwwRecord(request.Id));
    }

    private static string WithWorkReference(string log, UpdateWwwRecordRequest request, DateOnly today)
    {
        var record = MaintenanceRecords.Of(MaintenanceRecords.WwwLogPath, log).First(candidate => candidate.Id == request.Id);
        var eol = log.Contains("\r\n") ? "\r\n" : "\n";

        return log.Replace(record.Text, RecordWorkReferences.AppendUpdate(record.Text, request.Context, today, eol), StringComparison.Ordinal);
    }

    private static string? ChangeProblem(UpdateWwwRecordRequest request)
    {
        if (request.Status is not null && !Statuses.Contains(request.Status))
            return "status is open or resolved.";

        return FieldsOf(request).Count == 0 ? "give a status, resolution, preventive action or applied at to change." : null;
    }

    private static List<(string Name, string Value)> FieldsOf(UpdateWwwRecordRequest request)
    {
        (string Name, string? Value)[] fields = [("Status", request.Status), ("Resolution", request.Resolution), ("Preventive action", request.PreventiveAction), ("Applied at", request.AppliedAt)];

        return fields.Where(field => !string.IsNullOrWhiteSpace(field.Value)).Select(field => (field.Name, field.Value!)).ToList();
    }

    private static Outcome<UpdatedWwwRecord> NotFound(string id) =>
        Outcome<UpdatedWwwRecord>.Failure(Problem.NotFound($"{MaintenanceRecords.WwwLogPath} has no record {id} (vault_registers lists them)."));
}
