using PowerLoom.Features.Updates.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Updates;

// What a deploy replaced of the user's own edits (user decision 2026-11-30: say it, with where the old version is kept).
// The shipped skills are collected while the API applies them at its start; the agents' prompts and fields and the
// framework are replaced by the agent-runner at its start and read from the agent configuration, so the order the two
// start in doesn't matter. Everything listed stays until the user dismisses it.
public sealed class ReplacedEditsStore(PowerLoomDbContext db, AgentConfigReader agents, TimeProvider clock)
{
    public const string Key = "update:replacedEdits";

    private static readonly DateTime NeverDismissed = new(2000, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    public async Task<IReadOnlyList<ReplacedEdit>> ListAsync(CancellationToken cancellation)
    {
        var record = await ReadAsync(cancellation);
        var since = record.DismissedAt ?? NeverDismissed;
        var fromAgents = ReplacedAgentEdits.Of(await agents.ReplacementsAsync(since, cancellation));
        var framework = ReplacedAgentEdits.Framework(await agents.FrameworkReplacedAtAsync(since, cancellation));

        return record.Skills.Concat(fromAgents).Concat(framework).OrderBy(edit => edit.At).ThenBy(edit => edit.Label, StringComparer.Ordinal).ToList();
    }

    // A skill replaced again before the user dismissed the first notice is listed once, with the newer time.
    public async Task AddSkillsAsync(IReadOnlyList<ReplacedEdit> replaced, CancellationToken cancellation)
    {
        var record = await ReadAsync(cancellation);

        record.Skills = record.Skills.Where(kept => replaced.All(edit => edit.Label != kept.Label)).Concat(replaced).ToList();
        await GlobalSettings.SaveAsync(db, Key, record, cancellation);
    }

    public async Task DismissAsync(CancellationToken cancellation)
    {
        var record = new ReplacedEditsRecord { DismissedAt = clock.GetUtcNow().UtcDateTime };

        await GlobalSettings.SaveAsync(db, Key, record, cancellation);
    }

    private async Task<ReplacedEditsRecord> ReadAsync(CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<ReplacedEditsRecord>(db, Key, cancellation) ?? new ReplacedEditsRecord();
    }
}
