namespace PowerLoom.Domain.Pbis.Models;

// The base branch an answered base-branch question names, and when it was answered (WorkBases: the newest answer wins).
public sealed record AnsweredBase(string Branch, DateTime At);
