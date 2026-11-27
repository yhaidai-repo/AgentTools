namespace PowerLoom.Persistence.Entities;

// A file attached to an accepted report (screenshots, logs); shown to the author, never to an agent.
public sealed class ReceivedProblemReportFile
{
    public Guid Id { get; set; }

    public Guid ReportId { get; set; }

    public string Name { get; set; } = null!;

    public string MediaType { get; set; } = null!;

    public byte[] Content { get; set; } = [];
}
