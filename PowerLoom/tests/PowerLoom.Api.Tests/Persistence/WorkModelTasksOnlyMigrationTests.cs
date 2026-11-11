using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so each test stores rows of the old shape (a task with doneWhen and goal, a plan hash
// of the old formula, a schedule with acceptanceCriteria), runs the migration's SQL steps and reads them back. The transaction
// is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class WorkModelTasksOnlyMigrationTests(PowerLoomHost host)
{
    private const int Top = 8800001;
    private const int Child = 8800002;
    private const int Lone = 8800003;
    private const int Kept = 8800004;

    [Fact]
    public async Task Up_folds_doneWhen_into_the_body_of_an_open_task_and_drops_it_with_its_goal_mirror()
    {
        await InTransactionAsync(async db =>
        {
            await StoreTasksAsync(db);
            await RunUpAsync(db);

            Assert.Equal("Look at it\n\nDone when: It is looked at", await BodyAsync(db, "XT-WM-OPEN"));
            Assert.Equal("Done when: It is built", await BodyAsync(db, "XT-WM-EMPTY"));
            Assert.Equal("Done when: It is built", await BodyAsync(db, "XT-WM-NULL"));
            Assert.Equal("{\"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-OPEN"));
        });
    }

    [Fact]
    public async Task Up_folds_the_goal_too_when_it_says_something_else_and_the_done_when_line_only_when_it_is_not_there_exactly()
    {
        await InTransactionAsync(async db =>
        {
            await StoreTasksAsync(db);
            await RunUpAsync(db);

            Assert.Equal("Look at it\n\nGoal: Why it matters\n\nDone when: It is looked at", await BodyAsync(db, "XT-WM-GOAL"));
            Assert.Equal("Look at it\nDone when: It is looked at", await BodyAsync(db, "XT-WM-SAID"));
            Assert.Equal("{\"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-SAID"));
            Assert.Equal("Look at it. Done when: It is looked at, and more\n\nDone when: It is looked at", await BodyAsync(db, "XT-WM-NEAR"));
            Assert.Equal("Look at it\r\nDone when: It is looked at\r\n", await BodyAsync(db, "XT-WM-CRLF"));
        });
    }

    [Fact]
    public async Task Up_leaves_a_finished_task_a_demonstration_a_question_and_a_research_rationale_as_they_were()
    {
        await InTransactionAsync(async db =>
        {
            await StoreTasksAsync(db);
            await RunUpAsync(db);

            Assert.Equal("{\"goal\": \"It is looked at\", \"doneWhen\": \"It is looked at\", \"createdBy\": \"user\"}", await DataAsync(db, "XT-WM-DONE"));
            Assert.Equal(("Request", "{\"goal\": \"It is shown\", \"doneWhen\": \"It is shown\"}"), (await BodyAsync(db, "XT-WM-DEMO"), await DataAsync(db, "XT-WM-DEMO")));
            Assert.Equal("{\"doneWhen\": \"Answered\"}", await DataAsync(db, "Q-WM-1"));
            Assert.Equal("{\"goal\": \"Why it matters\"}", await DataAsync(db, "XT-WM-WHY"));
        });
    }

    [Fact]
    public async Task Up_gives_a_task_plan_that_did_not_change_the_hash_of_the_new_formula_so_it_does_not_look_out_of_date()
    {
        await InTransactionAsync(async db =>
        {
            await StoreTasksAsync(db);
            await StorePlanAsync(db, "XT-WM-OPEN", OldHash("XT-WM-OPEN", "Look at it", "It is looked at"));
            await StorePlanAsync(db, "XT-WM-DONE", OldHash("XT-WM-DONE", "Look at it", "It is looked at"));
            await StorePlanAsync(db, "XT-WM-GOAL", "the task was edited after the plan");
            await RunUpAsync(db);

            Assert.Equal(NewHash("XT-WM-OPEN", "Look at it\n\nDone when: It is looked at"), await PlanHashAsync(db, "XT-WM-OPEN"));
            Assert.Equal(NewHash("XT-WM-DONE", "Look at it"), await PlanHashAsync(db, "XT-WM-DONE"));
            Assert.Equal("the task was edited after the plan", await PlanHashAsync(db, "XT-WM-GOAL"));
        });
    }

    [Fact]
    public async Task Up_keeps_the_branch_an_item_with_a_plan_or_build_used_and_leaves_the_others_to_their_first_use()
    {
        await InTransactionAsync(async db =>
        {
            await StoreWorkItemsAsync(db);
            await RunUpAsync(db);

            Assert.Equal(["powerloom/pbi-8800001", "powerloom/pbi-8800001", "powerloom/pbi-8800003", null, "powerloom/pbi-custom"], await BranchesAsync(db, Top, Child, Lone, 8800009, Kept));
        });
    }

    [Fact]
    public async Task Up_folds_a_schedules_acceptance_criteria_into_its_description()
    {
        await InTransactionAsync(async db =>
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, enabled, params, task_type) VALUES ('wm one', '*', {PowerLoomHost.Vault}, '0 7 * * 1', true, '{{\"description\":\"Check retries\",\"acceptanceCriteria\":\"Lists every retry\",\"repos\":[]}}'::jsonb, 'research')");
            await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, enabled, params, task_type) VALUES ('wm two', '*', {PowerLoomHost.Vault}, '0 7 * * 1', true, '{{\"description\":\"\",\"acceptanceCriteria\":\"Looked at\"}}'::jsonb, 'research')");
            await RunUpAsync(db);

            Assert.Equal("Check retries\n\nDone when: Lists every retry", await DescriptionAsync(db, "wm one"));
            Assert.Equal("Done when: Looked at", await DescriptionAsync(db, "wm two"));
            Assert.False(await HasCriteriaAsync(db, "wm one"));
            Assert.False(await HasCriteriaAsync(db, "wm two"));
        });
    }

    [Fact]
    public async Task Up_run_again_changes_nothing_and_Down_only_drops_the_column()
    {
        await InTransactionAsync(async db =>
        {
            await StoreTasksAsync(db);
            await StorePlanAsync(db, "XT-WM-OPEN", OldHash("XT-WM-OPEN", "Look at it", "It is looked at"));
            await RunUpAsync(db);

            var once = (await BodyAsync(db, "XT-WM-OPEN"), await DataAsync(db, "XT-WM-OPEN"), await PlanHashAsync(db, "XT-WM-OPEN"));

            await RunUpAsync(db);

            Assert.Equal(once, (await BodyAsync(db, "XT-WM-OPEN"), await DataAsync(db, "XT-WM-OPEN"), await PlanHashAsync(db, "XT-WM-OPEN")));
            Assert.Single(new WorkModelTasksOnly().DownOperations.OfType<SqlOperation>());
            Assert.Equal("work_branch", Assert.Single(new WorkModelTasksOnly().DownOperations.OfType<DropColumnOperation>()).Name);
        });
    }

    private async Task InTransactionAsync(Func<PowerLoomDbContext, Task> test)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await test(db);
        await transaction.RollbackAsync();
    }

    private static async Task StoreTasksAsync(PowerLoomDbContext db)
    {
        const string both = """{"goal":"It is looked at","doneWhen":"It is looked at","createdBy":"user"}""";

        db.LocalItems.AddRange(
            Item("XT-WM-OPEN", "planning", ItemStatus.Open, "Look at it", both),
            Item("XT-WM-EMPTY", "planning", ItemStatus.Blocked, "", """{"goal":"It is built","doneWhen":"It is built"}"""),
            Item("XT-WM-NULL", "planning", ItemStatus.Open, null, """{"goal":"It is built","doneWhen":"It is built"}"""),
            Item("XT-WM-GOAL", "planning", ItemStatus.Open, "Look at it", """{"goal":"Why it matters","doneWhen":"It is looked at","createdBy":"user"}"""),
            Item("XT-WM-SAID", "planning", ItemStatus.InProgress, "Look at it\nDone when: It is looked at", both),
            Item("XT-WM-CRLF", "planning", ItemStatus.Open, "Look at it\r\nDone when: It is looked at\r\n", both),
            Item("XT-WM-NEAR", "planning", ItemStatus.Open, "Look at it. Done when: It is looked at, and more", both),
            Item("XT-WM-DONE", "planning", ItemStatus.Done, "Look at it", both),
            Item("XT-WM-DEMO", "demonstration", ItemStatus.Open, "Request", """{"goal":"It is shown","doneWhen":"It is shown"}"""),
            Item("Q-WM-1", "question", ItemStatus.Open, "What?", """{"doneWhen":"Answered"}"""),
            Item("XT-WM-WHY", "research", ItemStatus.Open, "Why?", """{"goal":"Why it matters"}"""));
        await db.SaveChangesAsync();
    }

    private static async Task StoreWorkItemsAsync(PowerLoomDbContext db)
    {
        db.WorkItems.AddRange(Pbi(Top, null, null), Pbi(Child, Top, null), Pbi(Lone, null, null), Pbi(8800009, null, null), Pbi(Kept, null, "powerloom/pbi-custom"));
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"INSERT INTO planning_snapshot (pbi_id, version, schema_version, inspect, plan) VALUES ({Child}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb)");
        await db.Database.ExecuteSqlAsync($"INSERT INTO planning_snapshot (pbi_id, version, schema_version, inspect, plan) VALUES ({Top}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb)");
        await db.Database.ExecuteSqlAsync($"INSERT INTO implementation_snapshot (pbi_id, version, schema_version, inspect, build, plan_version) VALUES ({Lone}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb, 1)");
        await db.Database.ExecuteSqlAsync($"INSERT INTO planning_snapshot (pbi_id, version, schema_version, inspect, plan) VALUES ({Kept}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb)");
    }

    private static WorkItem Pbi(int id, int? parent, string? branch)
    {
        return new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Source = WorkItemSource.Local, Type = "Product Backlog Item", Title = $"WM {id}", AdoState = "New", ContentHash = "h", PipelineStatus = PipelineStatus.New, Skills = "[]", ConfluencePages = "[]", SyncedAt = DateTime.UtcNow, ParentId = parent, WorkBranch = branch };
    }

    private static LocalItem Item(string id, string kind, ItemStatus status, string? body, string data)
    {
        return new LocalItem { Id = id, Kind = kind, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = "agent:*", Body = body, Data = data, HeldBy = "[]" };
    }

    private static Task StorePlanAsync(PowerLoomDbContext db, string taskId, string hash)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO planning_snapshot (task_id, version, schema_version, inspect, plan, pbi_content_hash) VALUES ({taskId}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb, {hash})");
    }

    private static string OldHash(string title, string body, string doneWhen) => Sha256(JsonSerializer.Serialize(new[] { title, body, doneWhen }));

    private static string NewHash(string title, string body) => Sha256(JsonSerializer.Serialize(new[] { title, body }));

    private static string Sha256(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    private static async Task RunUpAsync(PowerLoomDbContext db)
    {
        foreach (var operation in new WorkModelTasksOnly().UpOperations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(operation.Sql.Replace("{", "{{").Replace("}", "}}"));
    }

    private static Task<string> BodyAsync(PowerLoomDbContext db, string id) => db.Database.SqlQuery<string>($"SELECT coalesce(body, '<null>') AS \"Value\" FROM local_item WHERE id = {id}").SingleAsync();

    private static Task<string> DataAsync(PowerLoomDbContext db, string id) => db.Database.SqlQuery<string>($"SELECT data::text AS \"Value\" FROM local_item WHERE id = {id}").SingleAsync();

    private static Task<string> PlanHashAsync(PowerLoomDbContext db, string taskId) => db.Database.SqlQuery<string>($"SELECT pbi_content_hash AS \"Value\" FROM planning_snapshot WHERE task_id = {taskId}").SingleAsync();

    private static async Task<List<string?>> BranchesAsync(PowerLoomDbContext db, params int[] ids)
    {
        var rows = await db.WorkItems.AsNoTracking().Where(row => ids.Contains(row.AdoId)).ToDictionaryAsync(row => row.AdoId, row => row.WorkBranch);

        return ids.Select(id => rows[id]).ToList();
    }

    private static Task<string> DescriptionAsync(PowerLoomDbContext db, string name) => db.Database.SqlQuery<string>($"SELECT params->>'description' AS \"Value\" FROM task_schedule WHERE name = {name}").SingleAsync();

    private static Task<bool> HasCriteriaAsync(PowerLoomDbContext db, string name) => db.Database.SqlQuery<bool>($"SELECT params->'acceptanceCriteria' IS NOT NULL AS \"Value\" FROM task_schedule WHERE name = {name}").SingleAsync();
}
