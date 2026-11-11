using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    // Plan AB stage 1 (data only): a task has no acceptance criteria of its own, the PBI's apply (user, 2026-11-11). Open,
    // in-progress and blocked tasks that carry `doneWhen` get it as a last paragraph of their body ("Done when: ..."), unless
    // the body says it already, and lose `doneWhen` and its `goal` mirror. Finished tasks keep their data as history. A
    // schedule's saved task params fold `acceptanceCriteria` into `description` the same way. Executions with a PBI as their
    // target stay as they are: running ones finish, old ones show as before.
    public partial class WorkModelTasksOnly : Migration
    {
        private const string NotTasks = "('question', 'human', 'finding', 'research-result', 'test-report', 'demonstration-result')";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"""
                update local_item
                set body = case
                        when nullif(btrim(data->>'doneWhen'), '') is null then body
                        when position(btrim(data->>'doneWhen') in coalesce(body, '')) > 0 then body
                        when btrim(coalesce(body, '')) = '' then 'Done when: ' || btrim(data->>'doneWhen')
                        else body || E'\n\nDone when: ' || btrim(data->>'doneWhen')
                    end,
                    data = data - 'doneWhen' - 'goal'
                where status in ('open', 'in-progress', 'blocked')
                  and kind not in {NotTasks}
                  and data->'doneWhen' is not null
                """);

            migrationBuilder.Sql("""
                update task_schedule
                set params = (params - 'acceptanceCriteria') || jsonb_build_object('description', case
                        when position(btrim(params->>'acceptanceCriteria') in coalesce(params->>'description', '')) > 0 then params->>'description'
                        when btrim(coalesce(params->>'description', '')) = '' then 'Done when: ' || btrim(params->>'acceptanceCriteria')
                        else (params->>'description') || E'\n\nDone when: ' || btrim(params->>'acceptanceCriteria')
                    end)
                where nullif(btrim(coalesce(params->>'acceptanceCriteria', '')), '') is not null
                """);

            migrationBuilder.Sql("update task_schedule set params = params - 'acceptanceCriteria' where params->'acceptanceCriteria' is not null");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
