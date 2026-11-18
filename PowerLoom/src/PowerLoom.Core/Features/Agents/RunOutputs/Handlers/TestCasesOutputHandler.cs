using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The PBI's test cases become exactly what Azure DevOps links now: new and changed ones are written, unlinked ones go.
public sealed class TestCasesOutputHandler : IRunOutputHandler
{
    public string Kind => "test-cases";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<TestCasesOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;

        if (!await context.Db.WorkItems.AnyAsync(row => row.AdoId == request.PbiId, cancellation))
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"PBI-{request.PbiId} isn't in PowerLoom."));

        // One save per PBI at a time, so two saves never both insert the same case; the last of a repeated case in one request wins.
        await context.Db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"test-cases:{request.PbiId}"}, 0))", cancellation);

        var cases = request.Cases.GroupBy(item => item.AdoId).Select(group => group.Last()).ToList();
        var saved = await context.Db.TestCases.Where(row => row.PbiId == request.PbiId).ToListAsync(cancellation);

        context.Db.TestCases.RemoveRange(saved.Where(row => cases.All(item => item.AdoId != row.AdoId)));

        foreach (var item in cases)
            Upsert(context, saved, request.PbiId, item);

        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { cases = cases.Count }));
    }

    private static void Upsert(OutputContext context, List<TestCase> saved, int pbiId, TestCaseRow item)
    {
        var row = saved.FirstOrDefault(candidate => candidate.AdoId == item.AdoId);

        if (row is null)
            context.Db.TestCases.Add(row = new TestCase { PbiId = pbiId, AdoId = item.AdoId });

        (row.Title, row.State, row.Priority, row.Rev, row.StepsMd, row.Parameters, row.FetchedAt) = (item.Title, item.State, item.Priority, item.Rev, item.StepsMd, item.Parameters, DateTime.UtcNow);
    }
}
