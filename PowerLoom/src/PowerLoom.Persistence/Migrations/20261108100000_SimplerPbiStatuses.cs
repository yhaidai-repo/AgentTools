using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// A PBI's status no longer has a pair per task type (user decision 2026-11-08; PowerLoom Flow item L). The stored status,
// a bug's `found_in` and the PBI status history map as below. A PostgreSQL enum can't lose values, so the type is made
// again. Down maps back to the nearest old value: in-progress becomes refining; the stages merged into development stay in it.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261108100000_SimplerPbiStatuses")]
public sealed class SimplerPbiStatuses : Migration
{
    private const string NewLabels = "'new', 'in-progress', 'waiting-human', 'ready-for-dev', 'development', 'tested', 'test-failed', 'done', 'stale', 'closed'";

    private const string OldLabels = "'new', 'ready-for-refinement', 'refining', 'needs-research', 'researching', 'waiting-human', 'ready-for-design', 'designing', 'ready-for-dev', 'development', 'ready-for-test', 'testing', 'tested', 'test-failed', 'done', 'stale', 'closed'";

    private static readonly (string From, string To)[] Merged =
    [
        ("ready-for-refinement", "in-progress"),
        ("refining", "in-progress"),
        ("needs-research", "in-progress"),
        ("researching", "in-progress"),
        ("ready-for-design", "in-progress"),
        ("designing", "in-progress"),
        ("ready-for-test", "development"),
        ("testing", "development"),
    ];

    private static readonly (string From, string To)[] NearestOld = [("in-progress", "refining")];

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(Retype(NewLabels, Merged));

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(Retype(OldLabels, NearestOld));

    private static string Retype(string labels, (string From, string To)[] mapping) => $"""
        ALTER TYPE pipeline_status RENAME TO pipeline_status_old;
        CREATE TYPE pipeline_status AS ENUM ({labels});

        ALTER TABLE work_item ALTER COLUMN pipeline_status DROP DEFAULT;
        ALTER TABLE work_item ALTER COLUMN pipeline_status TYPE pipeline_status USING ({CaseOf("pipeline_status::text", mapping)})::pipeline_status;
        ALTER TABLE work_item ALTER COLUMN pipeline_status SET DEFAULT 'new'::pipeline_status;
        ALTER TABLE bug ALTER COLUMN found_in TYPE pipeline_status USING ({CaseOf("found_in::text", mapping)})::pipeline_status;
        DROP TYPE pipeline_status_old;

        UPDATE status_history
        SET from_status = {CaseOf("from_status", mapping)}, to_status = {CaseOf("to_status", mapping)}
        WHERE entity_kind = 'pbi';
        """;

    private static string CaseOf(string column, (string From, string To)[] mapping)
    {
        var whens = string.Join(" ", mapping.Select(pair => $"WHEN '{pair.From}' THEN '{pair.To}'"));

        return $"CASE {column} {whens} ELSE {column} END";
    }
}
