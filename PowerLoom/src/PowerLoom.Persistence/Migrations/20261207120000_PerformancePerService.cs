using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// KI-038: every PowerLoom service reports into the API's performance history; the rows so far are the API's own.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261207120000_PerformancePerService")]
public sealed class PerformancePerService : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE application_metric_sample ADD COLUMN service text NOT NULL DEFAULT 'api';
        ALTER TABLE application_metric_sample ALTER COLUMN service DROP DEFAULT;
        ALTER TABLE application_metric_sample ADD COLUMN cpu_ms double precision NULL CHECK (cpu_ms >= 0);
        ALTER TABLE application_metric_sample ADD COLUMN in_progress bigint NULL CHECK (in_progress >= 0);
        ALTER TABLE application_metric_sample DROP CONSTRAINT application_metric_sample_pkey;
        ALTER TABLE application_metric_sample ADD PRIMARY KEY (service, minute, instance_id);
        CREATE INDEX ix_application_metric_sample_minute ON application_metric_sample (minute);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DELETE FROM application_metric_sample WHERE service <> 'api';
        DROP INDEX ix_application_metric_sample_minute;
        ALTER TABLE application_metric_sample DROP CONSTRAINT application_metric_sample_pkey;
        ALTER TABLE application_metric_sample ADD PRIMARY KEY (minute, instance_id);
        ALTER TABLE application_metric_sample DROP COLUMN in_progress;
        ALTER TABLE application_metric_sample DROP COLUMN cpu_ms;
        ALTER TABLE application_metric_sample DROP COLUMN service;
        """);
}
