using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Persistence.Durability;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class DeadLettersRetentionTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Marker = "retention-test";
    private const string Vault = "dead-letters-retention-vault";

    private string? foundOperations;
    private Guid template;

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foundOperations = await GlobalSettings.ReadRawAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);
        await GlobalSettings.DeleteAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);
        await RemoveSeededRowsAsync();

        template = await StoreTemplateAsync();
    }

    public async Task DisposeAsync()
    {
        await RemoveSeededRowsAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await GlobalSettings.DeleteAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);

        if (foundOperations is not null)
        {
            db.Configs.Add(new Config { Key = LogRetentionStore.SettingsKey, Value = foundOperations, UpdatedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task A_real_run_removes_the_dead_letters_older_than_the_default_7_days_and_keeps_the_newer_ones()
    {
        await AddAsync(ageDays: 40, count: 2);
        await AddAsync(ageDays: 8, count: 1);
        await AddAsync(ageDays: 6, count: 2);

        var result = await CleanAsync(dryRun: false);

        Assert.Equal("3 rows", result.Note);
        Assert.Equal(2, await SeededRowsAsync());
        Assert.All(result.Actions, action => Assert.True(action.Deleted));
    }

    [Fact]
    public async Task A_preview_reports_the_rows_due_and_deletes_nothing()
    {
        await AddAsync(ageDays: 40, count: 3);
        await AddAsync(ageDays: 6, count: 1);

        var result = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("3 rows", result.Note);
        Assert.All(result.Actions, action => Assert.False(action.Deleted));
        Assert.Equal(4, await SeededRowsAsync());
    }

    [Fact]
    public async Task The_vault_dry_run_setting_does_not_keep_the_rows()
    {
        await AddAsync(ageDays: 40, count: 2);

        var result = await CleanAsync(dryRun: true);

        Assert.Equal("2 rows", result.Note);
        Assert.Equal(0, await SeededRowsAsync());
    }

    [Fact]
    public async Task A_saved_retention_replaces_the_default()
    {
        await AddAsync(ageDays: 10, count: 2);
        await AddAsync(ageDays: 2, count: 1);

        await SaveRetentionDaysAsync(5);

        var result = await CleanAsync(dryRun: false);

        Assert.Equal("2 rows", result.Note);
        Assert.Equal(1, await SeededRowsAsync());
    }

    [Fact]
    public async Task A_run_removes_at_most_the_cap_oldest_first_and_the_next_run_takes_the_rest()
    {
        await AddAsync(ageDays: 60, count: 3);
        await AddAsync(ageDays: 40, count: DeadLettersCleaner.MaxRowsPerRun);

        var first = await CleanAsync(dryRun: false);

        Assert.Equal($"{DeadLettersCleaner.MaxRowsPerRun} rows", first.Note);
        Assert.Equal(3, await SeededRowsAsync());
        Assert.Equal(0, await SeededRowsAsync(olderThanDays: 50));

        var second = await CleanAsync(dryRun: false);

        Assert.Equal("3 rows", second.Note);
        Assert.Equal(0, await SeededRowsAsync());
    }

    [Fact]
    public async Task Nothing_is_removed_when_no_dead_letter_is_past_the_retention()
    {
        await AddAsync(ageDays: 1, count: 2);

        var result = await CleanAsync(dryRun: false);

        Assert.Empty(result.Actions);
        Assert.Equal(2, await SeededRowsAsync());
    }

    private async Task<CleanerResult> CleanAsync(bool dryRun, bool preview = false)
    {
        using var scope = host.Host.Services.CreateScope();
        var context = new CleanupContext(Vault, new CleanupSettings { DryRun = dryRun }, DateTimeOffset.UtcNow, preview);
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().Single(cleaner => cleaner is DeadLettersCleaner);

        return await cleaner.CleanAsync(context, CancellationToken.None);
    }

    // Copies of one dead letter Wolverine itself stored, with the age set: a real row, so the table's own columns are right.
    private async Task AddAsync(int ageDays, int count)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var sentAt = DateTimeOffset.UtcNow.AddDays(-ageDays);

        await db.Database.ExecuteSqlAsync($"""
            insert into powerloom.wolverine_dead_letters (id, execution_time, body, message_type, received_at, source, exception_type, exception_message, sent_at, replayable)
            select gen_random_uuid(), execution_time, body, message_type, received_at, source, exception_type, exception_message, {sentAt}, false
            from powerloom.wolverine_dead_letters, generate_series(1, {count})
            where id = {template}
            """);
    }

    private async Task<Guid> StoreTemplateAsync()
    {
        var store = host.Host.Services.GetRequiredService<IMessageStore>();
        var envelope = new Envelope(new VaultProbe(Vault, Marker)) { Id = Guid.NewGuid(), MessageType = Marker, Data = [], Destination = new Uri("local://vault") };

        await store.Inbox.MoveToDeadLetterStorageAsync(envelope, new InvalidOperationException(Marker));

        using var scope = host.Host.Services.CreateScope();
        var now = DateTimeOffset.UtcNow;

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"update powerloom.wolverine_dead_letters set sent_at = {now} where id = {envelope.Id}");

        return envelope.Id;
    }

    private async Task SaveRetentionDaysAsync(int days)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), LogRetentionStore.SettingsKey, new { deadLetterRetentionDays = days }, CancellationToken.None);
    }

    // The seeded rows apart from the template, which is the newest of them and never due.
    private async Task<int> SeededRowsAsync(int? olderThanDays = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var before = DateTimeOffset.UtcNow.AddDays(-(olderThanDays ?? -1));

        return await db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from powerloom.wolverine_dead_letters where message_type = {Marker} and id <> {template} and sent_at < {before}").SingleAsync();
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"delete from powerloom.wolverine_dead_letters where message_type = {Marker}");
    }
}
