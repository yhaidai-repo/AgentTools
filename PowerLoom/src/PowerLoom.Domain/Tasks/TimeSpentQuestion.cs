using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks;

// The one question asked when a piece of work ends (user decision 2026-11-27): the hours the person spent on it, which the
// estimate calibration reads from the answer.
public static class TimeSpentQuestion
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly object Form = new { fields = new[] { new { id = "hours", label = "Hours you spent", kind = "number", required = true } } };

    // The time questions, in any status. They hold no agent and outlive their PBI's close.
    public static IQueryable<LocalItem> All(PowerLoomDbContext db)
    {
        return db.LocalItems.FromSql($"select * from local_item where data->'timeSpent' is not null");
    }

    // Null when this marker was asked about already, in any status, so work that ends Done again is not asked about twice.
    public static async Task<string?> AskAsync(PowerLoomDbContext db, TimeSpentSubject subject, CancellationToken cancellation)
    {
        if (await IsAskedAsync(db, subject.Marker, cancellation))
            return null;

        var question = $"How many hours did you spend on {subject.Title}?";
        var data = JsonSerializer.Serialize(new { timeSpent = subject.Marker, form = Form }, Json);

        return await HumanTasks.CreateAsync(db, new NewHumanTask(subject.Marker.PbiId, question, question, null, data, subject.Vault), cancellation);
    }

    public static Task<bool> IsAskedAsync(PowerLoomDbContext db, TimeSpentMarker marker, CancellationToken cancellation)
    {
        var json = JsonSerializer.Serialize(marker, Json);

        return db.LocalItems.FromSql($"select * from local_item where data->'timeSpent' = {json}::jsonb").AnyAsync(cancellation);
    }
}
