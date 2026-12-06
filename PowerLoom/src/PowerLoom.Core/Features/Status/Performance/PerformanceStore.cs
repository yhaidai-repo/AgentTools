using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Status.Performance;

public sealed class PerformanceStore(PowerLoomDbContext db, PerformanceRetention retention)
{
    private static readonly TimeSpan Step = TimeSpan.FromMinutes(5);
    private const double MillisecondsPerMinute = 60_000;

    public async Task SaveAsync(string service, IReadOnlyList<PerformanceSample> samples, DateTime now, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        foreach (var sample in samples)
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO application_metric_sample (service, minute, instance_id, requests, duration_ms, working_set_bytes, cpu_ms, in_progress)
                VALUES ({service}, {sample.Minute}, {sample.InstanceId}, {sample.Requests}, {sample.DurationMs}, {sample.WorkingSetBytes}, {sample.CpuMs}, {sample.InProgress})
                ON CONFLICT (service, minute, instance_id) DO UPDATE SET
                    requests = GREATEST(application_metric_sample.requests, excluded.requests),
                    duration_ms = GREATEST(application_metric_sample.duration_ms, excluded.duration_ms),
                    working_set_bytes = GREATEST(application_metric_sample.working_set_bytes, excluded.working_set_bytes),
                    cpu_ms = GREATEST(application_metric_sample.cpu_ms, excluded.cpu_ms),
                    in_progress = GREATEST(application_metric_sample.in_progress, excluded.in_progress)
                """, cancellation);
        }
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM application_metric_sample WHERE minute < {OldestKept(now)}", cancellation);
        await transaction.CommitAsync(cancellation);
    }

    public DateTime OldestKept(DateTime now) => PerformanceAccumulator.MinuteOf(now).AddHours(-retention.Hours);

    public async Task<PerformanceHistory> ReadAsync(string service, DateTime now, CancellationToken cancellation)
    {
        var to = PerformanceAccumulator.MinuteOf(now);
        var from = OldestKept(now);
        var aggregates = await ReadAggregatesAsync(service, from, to, cancellation);
        var services = await ReadServicesAsync(from, to, cancellation);

        return new PerformanceHistory(from, to, (int)Step.TotalSeconds, PointsOf(aggregates, from, to), service, services);
    }

    private Task<List<PerformanceAggregate>> ReadAggregatesAsync(string service, DateTime from, DateTime to, CancellationToken cancellation)
    {
        return db.Database.SqlQuery<PerformanceAggregate>($"""
            SELECT date_bin('5 minutes', minute, '1970-01-01 00:00:00+00'::timestamptz) AS "At",
                   SUM(requests)::bigint AS "Requests", SUM(duration_ms) AS "DurationMs",
                   MAX(working_set_bytes) AS "WorkingSetBytes", COUNT(DISTINCT minute) AS "ObservedMinutes",
                   SUM(cpu_ms) AS "CpuMs", MAX(in_progress) AS "InProgress"
            FROM application_metric_sample WHERE service = {service} AND minute >= {from} AND minute < {to}
            GROUP BY 1 ORDER BY 1
            """).ToListAsync(cancellation);
    }

    // The services with data in the window, in the dashboard's order.
    private async Task<IReadOnlyList<string>> ReadServicesAsync(DateTime from, DateTime to, CancellationToken cancellation)
    {
        var reported = await db.Database.SqlQuery<string>($"""
            SELECT DISTINCT service AS "Value" FROM application_metric_sample WHERE minute >= {from} AND minute < {to}
            """).ToListAsync(cancellation);

        return PerformanceServices.All.Where(reported.Contains).ToList();
    }

    private static List<PerformancePoint> PointsOf(List<PerformanceAggregate> aggregates, DateTime from, DateTime to)
    {
        var byTime = aggregates.ToDictionary(row => row.At);
        var points = new List<PerformancePoint>();

        for (var at = new DateTime(from.Ticks - from.Ticks % Step.Ticks, DateTimeKind.Utc); at < to; at += Step)
        {
            points.Add(PointAt(at, byTime.GetValueOrDefault(at)));
        }

        return points;
    }

    // CPU is the average share of one core over the minutes observed: 60,000 CPU-ms in a minute is 100 %.
    private static PerformancePoint PointAt(DateTime at, PerformanceAggregate? row)
    {
        if (row is null)
            return new PerformancePoint(at, null, null, null, 0, null, null);

        return new PerformancePoint(at,
            row.Requests / (double)row.ObservedMinutes,
            row.Requests == 0 ? null : row.DurationMs / row.Requests,
            row.WorkingSetBytes,
            (int)row.ObservedMinutes,
            row.CpuMs / (row.ObservedMinutes * MillisecondsPerMinute) * 100,
            row.InProgress);
    }
}
