namespace PowerLoom.Domain.Tasks.HumanSteps.Models;

// A step's pbi.repos, pbi.skills or pbi.branch target as the apps save it: `Add` and `Remove` hold repo or skill names, `Branch` and `Base` the work branch.
public sealed record PbiStepTarget(string Setting, int AdoId, IReadOnlyList<string> Add, IReadOnlyList<string> Remove, string? Branch, string? Base);
