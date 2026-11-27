using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Reports;

// The running PowerLoom: the latest migration its database has and when this backend assembly was written.
public sealed class ProblemReportBuilds(PowerLoomDbContext db)
{
    public async Task<ProblemReportBuild> CurrentAsync(CancellationToken cancellation)
    {
        var applied = await db.Database.GetAppliedMigrationsAsync(cancellation);
        var builtAt = File.GetLastWriteTimeUtc(typeof(ProblemReportBuilds).Assembly.Location);

        return new ProblemReportBuild(applied.LastOrDefault() ?? "", builtAt);
    }
}
