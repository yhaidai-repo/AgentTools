namespace PowerLoom.Features.Docs.CodeRules.Models;

// The note the rules went into and each draft's rule id, in the order sent: a new id, or the id of the rule the draft's source was added to.
public sealed record AppendedCodeRules(string Path, IReadOnlyList<string> Ids);
