using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// Planning and implementation also run on a task without a PBI (PowerLoom Flow I2): their versions belong to the PBI or to
// the task the work started from, never both. Rows that exist keep their PBI.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261107120000_TaskSnapshots")]
public sealed class TaskSnapshots : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE planning_snapshot ADD COLUMN task_id text NULL REFERENCES local_item(id);
        ALTER TABLE planning_snapshot ALTER COLUMN pbi_id DROP NOT NULL;
        ALTER TABLE planning_snapshot ADD CONSTRAINT planning_snapshot_one_owner CHECK ((pbi_id IS NULL) <> (task_id IS NULL));
        CREATE UNIQUE INDEX planning_snapshot_task_version_uq ON planning_snapshot (task_id, version);

        ALTER TABLE implementation_snapshot ADD COLUMN task_id text NULL REFERENCES local_item(id);
        ALTER TABLE implementation_snapshot ALTER COLUMN pbi_id DROP NOT NULL;
        ALTER TABLE implementation_snapshot ADD CONSTRAINT implementation_snapshot_one_owner CHECK ((pbi_id IS NULL) <> (task_id IS NULL));
        CREATE UNIQUE INDEX implementation_snapshot_task_version_uq ON implementation_snapshot (task_id, version);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DELETE FROM implementation_snapshot WHERE task_id IS NOT NULL;
        DROP INDEX implementation_snapshot_task_version_uq;
        ALTER TABLE implementation_snapshot DROP CONSTRAINT implementation_snapshot_one_owner;
        ALTER TABLE implementation_snapshot ALTER COLUMN pbi_id SET NOT NULL;
        ALTER TABLE implementation_snapshot DROP COLUMN task_id;

        DELETE FROM planning_snapshot WHERE task_id IS NOT NULL;
        DROP INDEX planning_snapshot_task_version_uq;
        ALTER TABLE planning_snapshot DROP CONSTRAINT planning_snapshot_one_owner;
        ALTER TABLE planning_snapshot ALTER COLUMN pbi_id SET NOT NULL;
        ALTER TABLE planning_snapshot DROP COLUMN task_id;
        """);
}
