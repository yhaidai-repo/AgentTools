using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so each test turns it back to the old statuses (Down) inside a transaction,
// stores old values with SQL, runs Up and reads what the migration made of them. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class SimplerPbiStatusesMigrationTests(PowerLoomHost host)
{
    private const int Pbi = 69701;
    private const int BugId = 69702;

    [Theory]
    [InlineData("new", "new")]
    [InlineData("ready-for-refinement", "in-progress")]
    [InlineData("refining", "in-progress")]
    [InlineData("needs-research", "in-progress")]
    [InlineData("researching", "in-progress")]
    [InlineData("waiting-human", "waiting-human")]
    [InlineData("ready-for-design", "in-progress")]
    [InlineData("designing", "in-progress")]
    [InlineData("ready-for-dev", "ready-for-dev")]
    [InlineData("development", "development")]
    [InlineData("ready-for-test", "development")]
    [InlineData("testing", "development")]
    [InlineData("tested", "tested")]
    [InlineData("test-failed", "test-failed")]
    [InlineData("done", "done")]
    [InlineData("stale", "stale")]
    [InlineData("closed", "closed")]
    public async Task Up_maps_the_stored_status_the_bug_found_in_and_the_history_of_every_old_status(string old, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedBugOfPbiAsync(db);
        await RunAsync(db, new SimplerPbiStatuses().DownOperations);
        await StoreOldStatusAsync(db, old);
        await RunAsync(db, new SimplerPbiStatuses().UpOperations);

        Assert.Equal(expected, await TextAsync(db, $"SELECT pipeline_status::text AS \"Value\" FROM work_item WHERE ado_id = {Pbi}"));
        Assert.Equal(expected, await TextAsync(db, $"SELECT found_in::text AS \"Value\" FROM bug WHERE work_item_id = {BugId}"));
        Assert.Equal($"{expected}>{expected}", await TextAsync(db, $"SELECT from_status || '>' || to_status AS \"Value\" FROM status_history WHERE entity_id = '{Pbi}'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_maps_a_history_row_without_a_from_status_and_leaves_the_history_of_items_alone()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedBugOfPbiAsync(db);
        await RunAsync(db, new SimplerPbiStatuses().DownOperations);
        await db.Database.ExecuteSqlRawAsync($"INSERT INTO status_history (entity_kind, entity_id, from_status, to_status, actor) VALUES ('pbi', '{Pbi}', NULL, 'refining', 'sync'), ('item', 'RT-{Pbi}-001', 'open', 'in-progress', 'agent')");
        await RunAsync(db, new SimplerPbiStatuses().UpOperations);

        Assert.Equal("NULL>in-progress", await TextAsync(db, $"SELECT coalesce(from_status, 'NULL') || '>' || to_status AS \"Value\" FROM status_history WHERE entity_kind = 'pbi' AND entity_id = '{Pbi}'"));
        Assert.Equal("open>in-progress", await TextAsync(db, $"SELECT from_status || '>' || to_status AS \"Value\" FROM status_history WHERE entity_kind = 'item' AND entity_id = 'RT-{Pbi}-001'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_new_pbi_still_starts_at_new()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync($"INSERT INTO work_item (ado_id, vault, type, title, ado_state, rev, content_hash, skills, confluence_pages, synced_at) VALUES ({Pbi}, '{PowerLoomHost.Vault}', 'Product Backlog Item', 'PBI', 'New', 1, 'h', '[]', '[]', now())");

        Assert.Equal("new", await TextAsync(db, $"SELECT pipeline_status::text AS \"Value\" FROM work_item WHERE ado_id = {Pbi}"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_maps_in_progress_to_refining_and_keeps_the_other_statuses()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedBugOfPbiAsync(db);
        await db.Database.ExecuteSqlRawAsync($"UPDATE work_item SET pipeline_status = 'in-progress' WHERE ado_id = {Pbi}");
        await db.Database.ExecuteSqlRawAsync($"UPDATE bug SET found_in = 'tested' WHERE work_item_id = {BugId}");
        await db.Database.ExecuteSqlRawAsync($"INSERT INTO status_history (entity_kind, entity_id, from_status, to_status, actor) VALUES ('pbi', '{Pbi}', 'new', 'in-progress', 'sync'), ('item', 'RT-{Pbi}-001', 'open', 'in-progress', 'agent')");
        await RunAsync(db, new SimplerPbiStatuses().DownOperations);

        Assert.Equal("refining", await TextAsync(db, $"SELECT pipeline_status::text AS \"Value\" FROM work_item WHERE ado_id = {Pbi}"));
        Assert.Equal("tested", await TextAsync(db, $"SELECT found_in::text AS \"Value\" FROM bug WHERE work_item_id = {BugId}"));
        Assert.Equal("new>refining", await TextAsync(db, $"SELECT from_status || '>' || to_status AS \"Value\" FROM status_history WHERE entity_kind = 'pbi' AND entity_id = '{Pbi}'"));
        Assert.Equal("open>in-progress", await TextAsync(db, $"SELECT from_status || '>' || to_status AS \"Value\" FROM status_history WHERE entity_kind = 'item' AND entity_id = 'RT-{Pbi}-001'"));
        await transaction.RollbackAsync();
    }

    private static async Task SeedBugOfPbiAsync(PowerLoomDbContext db)
    {
        ReviewFixSeed.Pbi(db, Pbi, PowerLoomHost.Vault);
        ReviewFixSeed.Pbi(db, BugId, PowerLoomHost.Vault);
        db.Bugs.Add(new Bug { WorkItemId = BugId, PbiId = Pbi, Source = BugSource.Internal, ReportedBy = "test", FoundIn = PipelineStatus.Development });

        await db.SaveChangesAsync();
    }

    private static async Task StoreOldStatusAsync(PowerLoomDbContext db, string old)
    {
        await db.Database.ExecuteSqlAsync($"UPDATE work_item SET pipeline_status = {old}::pipeline_status WHERE ado_id = {Pbi}");
        await db.Database.ExecuteSqlAsync($"UPDATE bug SET found_in = {old}::pipeline_status WHERE work_item_id = {BugId}");
        await db.Database.ExecuteSqlAsync($"INSERT INTO status_history (entity_kind, entity_id, from_status, to_status, actor) VALUES ('pbi'::entity_kind, {Pbi.ToString()}, {old}, {old}, 'sync')");
    }

    private static async Task RunAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(operation.Sql);
    }

    private static Task<string> TextAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<string>(sql).SingleAsync();
}
