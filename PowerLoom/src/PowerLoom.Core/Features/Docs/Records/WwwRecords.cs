using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using Wolverine;

namespace PowerLoom.Features.Docs.Records;

// A new What-went-wrong record: saved, then queued for the vault's www-log.md. The caller has checked that the vault is one.
public sealed class WwwRecords(PowerLoomDbContext db, IMessageBus bus)
{
    private static readonly string[] Kinds = ["complaint", "notice"];
    private static readonly string[] Faults = ["Human", "Agent", "Human, Agent"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Outcome<CreatedWwwRecord>> AddAsync(string vault, CreateWwwRecordRequest request, CancellationToken cancellation)
    {
        var problem = await ProblemOfAsync(vault, request, cancellation);

        if (problem is not null)
            return Outcome<CreatedWwwRecord>.Failure(Problem.Invalid(problem));

        var record = RowOf(vault, request);

        db.WwwRecords.Add(record);
        await db.SaveChangesAsync(cancellation);
        await bus.PublishAsync(new AddRecord(vault, RecordKind.Www, record.Id.ToString()));

        return Outcome<CreatedWwwRecord>.Success(new CreatedWwwRecord(record.Id));
    }

    private async Task<string?> ProblemOfAsync(string vault, CreateWwwRecordRequest request, CancellationToken cancellation)
    {
        if (!Kinds.Contains(request.Kind) || !Faults.Contains(request.Fault))
            return $"Kind is one of {string.Join(", ", Kinds)} and fault one of {string.Join(" | ", Faults)}.";

        return await RecordContextValidation.ProblemAsync(request.Context, vault, db, cancellation);
    }

    private static WwwRecord RowOf(string vault, CreateWwwRecordRequest request)
    {
        return new WwwRecord
        {
            Vault = vault,
            Title = request.Title.Trim(),
            Kind = request.Kind,
            Project = request.Project.Trim(),
            Planned = request.Planned,
            Happened = request.Happened,
            Fault = request.Fault,
            RootCause = request.RootCause,
            Resolution = request.Resolution,
            PreventiveAction = request.PreventiveAction,
            Assumptions = request.Assumptions,
            Source = request.Source,
            WorkContext = request.Context is null ? null : JsonSerializer.Serialize(request.Context, Json),
        };
    }
}
