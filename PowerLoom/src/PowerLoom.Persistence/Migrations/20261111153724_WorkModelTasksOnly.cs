using Microsoft.EntityFrameworkCore.Migrations;
using PowerLoom.Persistence.Settings;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    // Plan AB stage 1: a task has no acceptance criteria of its own, the PBI's apply (user, 2026-11-11), and a work item keeps the
    // branch its work started on. The steps, in this order (each can run again and finds nothing left to do):
    //  1. work_item.work_branch, filled for every item that already has a plan or build with the branch they used (a child item
    //     used its parent's), so nesting never moves a branch.
    //  2. The stored plan hash of a task without a PBI: the formula changed from (title, body, doneWhen) to (title, body), and the
    //     body of an open task gains its "Done when" line below, so each unchanged plan gets the hash of the new formula.
    //  3. Open, in-progress and blocked tasks that carry doneWhen get it as a last paragraph of their body (with their goal when it
    //     says something else), unless the body has that exact "Done when: ..." line already; doneWhen and goal then leave data.
    //     Finished tasks keep their data as history; a demonstration keeps its body, because its request hash is made from it.
    //  4. A schedule's saved task params fold acceptanceCriteria into description the same way.
    //  5. The moment nesting began is stored in the global config (WorkItemNesting.StartedAtKey), so the sync can tell old rows.
    // Line endings are compared as \n, so a body saved with CRLF is not given its "Done when" line twice.
    // Executions with a PBI as their target stay as they are: running ones finish, old ones show as before. The fold is one way:
    // Down drops the column and deliberately restores nothing.
    public partial class WorkModelTasksOnly : Migration
    {
        private const string NotTasks = "('question', 'human', 'finding', 'research-result', 'test-report', 'demonstration-result')";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "work_branch",
                table: "work_item",
                type: "text",
                nullable: true);

            migrationBuilder.Sql(KeepTheBranchesInUse());
            migrationBuilder.Sql(RecomputeTaskPlanHashes());
            migrationBuilder.Sql(FoldDoneWhenIntoOpenTasks());
            migrationBuilder.Sql(FoldAcceptanceCriteriaIntoSchedules());
            migrationBuilder.Sql("update task_schedule set params = params - 'acceptanceCriteria' where params->'acceptanceCriteria' is not null;");
            migrationBuilder.Sql(StoreWhenNestingBegan());
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"delete from config where key = '{WorkItemNesting.StartedAtKey}';");
            migrationBuilder.DropColumn(
                name: "work_branch",
                table: "work_item");
        }

        private static string StoreWhenNestingBegan() => $"""
            insert into config (key, value)
            values ('{WorkItemNesting.StartedAtKey}', to_jsonb(to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
            on conflict (key) do nothing;
            """;

        private static string KeepTheBranchesInUse() => """
            update work_item item
            set work_branch = 'powerloom/pbi-' || coalesce(item.parent_id, item.ado_id)
            where item.work_branch is null
              and (exists (select 1 from planning_snapshot plan where plan.pbi_id = item.ado_id)
                or exists (select 1 from implementation_snapshot build where build.pbi_id = item.ado_id));
            """;

        private static string RecomputeTaskPlanHashes() => string.Concat("""
            update planning_snapshot snapshot
            set pbi_content_hash =
            """, Hash("to_json(task.title)::text || ',' || to_json(", BodyAfterTheFold("task"), ")::text"), """

            from local_item task
            where snapshot.task_id = task.id
              and snapshot.pbi_content_hash =
            """, Hash("to_json(task.title)::text || ',' || to_json(coalesce(task.body, ''))::text || ',' || to_json(coalesce(task.data->>'doneWhen', ''))::text"), ";");

        private static string FoldDoneWhenIntoOpenTasks() => string.Concat("update local_item task set body = ", BodyAfterTheFold("task"), ", data = data - 'doneWhen' - 'goal' where ", Folds("task"), ";");

        // The text of the JSON array [title, body] (or with a third element) the way JSON.stringify writes it, hashed as sha256 hex.
        private static string Hash(string elements) => string.Concat("encode(sha256(convert_to('[' || ", elements, " || ']', 'UTF8')), 'hex')");

        private static string Hash(string beforeBody, string body, string afterBody) => Hash(string.Concat(beforeBody, body, afterBody));

        private static string Folds(string task) => string.Concat(
            task, ".status in ('open', 'in-progress', 'blocked') and ", task, ".kind not in ", NotTasks, " and ", task, ".kind <> 'demonstration' and nullif(btrim(", task, ".data->>'doneWhen'), '') is not null");

        // The body, or for a task that folds: its text, the goal when it says something else, and the "Done when" line, unless the
        // body has that exact line already.
        private static string BodyAfterTheFold(string task)
        {
            var done = string.Concat("btrim(", task, ".data->>'doneWhen')");
            var goal = string.Concat("nullif(btrim(", task, ".data->>'goal'), '')");
            var body = string.Concat("coalesce(", task, ".body, '')");
            var folded = string.Concat(
                "array_to_string(array_remove(array[case when btrim(", body, ") = '' then null else ", body, " end, case when ", goal, " is not null and ", goal, " <> ", done, " then 'Goal: ' || ", goal, " end, 'Done when: ' || ", done, "], null), E'\\n\\n')");

            return string.Concat("case when ", Folds(task), " and not ", Lines(body), " @> array['Done when: ' || ", done, "] then ", folded, " else ", body, " end");
        }

        // The lines of a text, whatever its line endings.
        private static string Lines(string text) => string.Concat("string_to_array(replace(replace(", text, ", E'\\r\\n', E'\\n'), E'\\r', E'\\n'), E'\\n')");

        private static string FoldAcceptanceCriteriaIntoSchedules() => """
            update task_schedule
            set params = (params - 'acceptanceCriteria') || jsonb_build_object('description', case
                    when string_to_array(replace(replace(coalesce(params->>'description', ''), E'\r\n', E'\n'), E'\r', E'\n'), E'\n') @> array['Done when: ' || btrim(params->>'acceptanceCriteria')] then params->>'description'
                    when btrim(coalesce(params->>'description', '')) = '' then 'Done when: ' || btrim(params->>'acceptanceCriteria')
                    else (params->>'description') || E'\n\nDone when: ' || btrim(params->>'acceptanceCriteria')
                end)
            where nullif(btrim(coalesce(params->>'acceptanceCriteria', '')), '') is not null;
            """;
    }
}
