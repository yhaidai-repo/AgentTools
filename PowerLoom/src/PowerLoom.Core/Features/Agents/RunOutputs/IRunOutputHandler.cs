using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs;

// One kind of run output: the writes of a run's commit that the runner used to make straight to Postgres. A new kind is a
// new handler; the endpoint, the journal and the transaction stay as they are.
public interface IRunOutputHandler
{
    string Kind { get; }

    // False for an output that belongs to no run (a PBI's work branch, its test cases): the run id of the call may be 0.
    bool NeedsRun => true;

    // False for an output that replaces what it writes, so repeating it changes nothing and it needs no step key.
    bool IsJournaled => true;

    // True for an output that may also be written outside a commit step (an item for a person made when a task blocks), without a step key.
    bool JournalIsOptional => false;

    Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation);
}
