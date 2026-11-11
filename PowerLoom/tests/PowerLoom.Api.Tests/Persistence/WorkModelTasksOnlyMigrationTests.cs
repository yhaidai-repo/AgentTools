using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so each test stores rows of the old shape (a task with doneWhen and goal, a schedule
// with acceptanceCriteria), runs the migration's SQL steps and reads them back. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class WorkModelTasksOnlyMigrationTests(PowerLoomHost host)
{
    [Fact]
    public async Task Up_folds_doneWhen_into_the_body_of_an_open_task_and_drops_it_with_its_goal_mirror()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreTasksAsync(db);
        await RunSqlAsync(db);

        Assert.Equal("Look at it\n\nDone when: It is looked at", await BodyAsync(db, "XT-WM-OPEN"));
        Assert.Equal("Done when: It is built", await BodyAsync(db, "XT-WM-EMPTY"));
        Assert.Equal("Look at it. Done when: It is looked at", await BodyAsync(db, "XT-WM-SAID"));
        Assert.Equal("{\"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-OPEN"));
        Assert.Equal("{\"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-SAID"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_leaves_a_finished_task_a_question_and_a_research_rationale_as_they_were()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreTasksAsync(db);
        await RunSqlAsync(db);

        Assert.Equal("{\"goal\": \"It is looked at\", \"doneWhen\": \"It is looked at\", \"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-DONE"));
        Assert.Equal("{\"doneWhen\": \"Answered\"}", await DataAsync(db, "Q-WM-1"));
        Assert.Equal("{\"goal\": \"Why it matters\"}", await DataAsync(db, "XT-WM-WHY"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_folds_a_schedules_acceptance_criteria_into_its_description()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, enabled, params, task_type) VALUES ('wm one', '*', {PowerLoomHost.Vault}, '0 7 * * 1', true, '{{\"description\":\"Check retries\",\"acceptanceCriteria\":\"Lists every retry\",\"repos\":[]}}'::jsonb, 'research')");
        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, enabled, params, task_type) VALUES ('wm two', '*', {PowerLoomHost.Vault}, '0 7 * * 1', true, '{{\"description\":\"\",\"acceptanceCriteria\":\"Looked at\"}}'::jsonb, 'research')");
        await RunSqlAsync(db);

        Assert.Equal("Check retries\n\nDone when: Lists every retry", await DescriptionAsync(db, "wm one"));
        Assert.Equal("Done when: Looked at", await DescriptionAsync(db, "wm two"));
        Assert.False(await HasCriteriaAsync(db, "wm one"));
        Assert.False(await HasCriteriaAsync(db, "wm two"));
        await transaction.RollbackAsync();
    }

    private static async Task StoreTasksAsync(PowerLoomDbContext db)
    {
        db.LocalItems.AddRange(
            Item("XT-WM-OPEN", "planning", ItemStatus.Open, "Look at it", """{"goal":"It is looked at","doneWhen":"It is looked at","createdBy":"user"}"""),
            Item("XT-WM-EMPTY", "planning", ItemStatus.Blocked, "", """{"goal":"It is built","doneWhen":"It is built"}"""),
            Item("XT-WM-SAID", "planning", ItemStatus.InProgress, "Look at it. Done when: It is looked at", """{"goal":"It is looked at","doneWhen":"It is looked at","createdBy":"user"}"""),
            Item("XT-WM-DONE", "planning", ItemStatus.Done, "Look at it", """{"goal":"It is looked at","doneWhen":"It is looked at","createdBy":"user"}"""),
            Item("Q-WM-1", "question", ItemStatus.Open, "What?", """{"doneWhen":"Answered"}"""),
            Item("XT-WM-WHY", "research", ItemStatus.Open, "Why?", """{"goal":"Why it matters"}"""));
        await db.SaveChangesAsync();
    }

    private static LocalItem Item(string id, string kind, ItemStatus status, string body, string data)
    {
        return new LocalItem { Id = id, Kind = kind, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = "agent:*", Body = body, Data = data, HeldBy = "[]" };
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db)
    {
        foreach (var operation in new WorkModelTasksOnly().UpOperations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(operation.Sql.Replace("{", "{{").Replace("}", "}}"));
    }

    private static Task<string> BodyAsync(PowerLoomDbContext db, string id) => db.Database.SqlQuery<string>($"SELECT body AS \"Value\" FROM local_item WHERE id = {id}").SingleAsync();

    private static Task<string> DataAsync(PowerLoomDbContext db, string id) => db.Database.SqlQuery<string>($"SELECT data::text AS \"Value\" FROM local_item WHERE id = {id}").SingleAsync();

    private static Task<string> DescriptionAsync(PowerLoomDbContext db, string name) => db.Database.SqlQuery<string>($"SELECT params->>'description' AS \"Value\" FROM task_schedule WHERE name = {name}").SingleAsync();

    private static Task<bool> HasCriteriaAsync(PowerLoomDbContext db, string name) => db.Database.SqlQuery<bool>($"SELECT params->'acceptanceCriteria' IS NOT NULL AS \"Value\" FROM task_schedule WHERE name = {name}").SingleAsync();
}
