using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// `RunId` is 0 for the outputs that belong to no run (a PBI's work branch, its test cases). `Written` carries what an
// output of the step answers to the outputs after it (the ids the review's new comments got).
public sealed record OutputContext(long RunId, PowerLoomDbContext Db)
{
    public Dictionary<string, List<string>> Written { get; } = [];

    // The ids of the step's items by alias, for the text of the outputs after them.
    public Dictionary<string, string> Aliases { get; } = [];

    // True once an items output wrote nothing (its flow execution was cancelled): what names those items has nothing to name.
    public bool ItemsSkipped { get; set; }

    // The run's task and that task's flow execution, read once per request by the item writer.
    public RunTaskLink? TaskLink { get; set; }
}
