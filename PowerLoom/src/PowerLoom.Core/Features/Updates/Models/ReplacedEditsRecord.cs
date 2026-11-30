namespace PowerLoom.Features.Updates.Models;

// The stored `update:replacedEdits` config row. The skills replaced at a start are kept here; an agent's or the
// framework's replacement is read from the agent configuration, which the agent-runner writes at its own start.
// `DismissedAt`: the user's "Got it"; nothing replaced before it is listed.
public sealed class ReplacedEditsRecord
{
    public List<ReplacedEdit> Skills { get; set; } = [];

    public DateTime? DismissedAt { get; set; }
}
