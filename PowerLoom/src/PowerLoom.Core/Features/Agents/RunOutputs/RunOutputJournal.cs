using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs;

// agent_commit_step: what a commit step answered, per root run and step key, so a retried or resumed commit gets the same
// answer and writes nothing twice. The row is written in the transaction of the step's writes.
public static class RunOutputJournal
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // One step of one root run at a time: a retry that arrives while the first try is still running waits for its answer.
    public static Task LockAsync(PowerLoomDbContext db, long rootRunId, string stepKey, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"{rootRunId}:{stepKey}"}, 0))", cancellation);
    }

    public static async Task<StoredStep?> FindAsync(PowerLoomDbContext db, long rootRunId, string stepKey, CancellationToken cancellation)
    {
        var stored = await db.Database
            .SqlQuery<string>($"select result::text as \"Value\" from agent_commit_step where root_run_id = {rootRunId} and step_key = {stepKey}")
            .SingleOrDefaultAsync(cancellation);

        return stored is null ? null : JsonSerializer.Deserialize<StoredStep>(stored, Json);
    }

    public static Task RecordAsync(PowerLoomDbContext db, long rootRunId, string stepKey, StoredStep step, CancellationToken cancellation)
    {
        var result = JsonSerializer.Serialize(step, Json);

        return db.Database.ExecuteSqlAsync($"insert into agent_commit_step(root_run_id, step_key, result) values ({rootRunId}, {stepKey}, {result}::jsonb)", cancellation);
    }
}
