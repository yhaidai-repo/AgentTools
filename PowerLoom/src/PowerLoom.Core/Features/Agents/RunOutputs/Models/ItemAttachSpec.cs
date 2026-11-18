namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The item joins the open item of `Kind` on its PBI, other than `ExcludeTaskId`, instead of making a new one.
public sealed record ItemAttachSpec(string Kind, string? ExcludeTaskId);
