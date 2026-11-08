namespace PowerLoom.Features.Cleanup.Models;

// One artefact of a cleanup report: what it is, its size and its age in days (null where the store doesn't know it).
public sealed record CleanupTarget(string Target, long Bytes, int? AgeDays);
