namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The implementation tasks a plan hands on to.
public sealed record ReviewReadersOutput(List<string> TaskIds);
