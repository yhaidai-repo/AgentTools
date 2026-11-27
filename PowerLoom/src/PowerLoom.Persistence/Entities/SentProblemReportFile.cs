namespace PowerLoom.Persistence.Entities;

public sealed class SentProblemReportFile
{
    public Guid Id { get; set; }

    public Guid ReportId { get; set; }

    public string Name { get; set; } = null!;

    public string MediaType { get; set; } = null!;

    public byte[] Content { get; set; } = [];
}
