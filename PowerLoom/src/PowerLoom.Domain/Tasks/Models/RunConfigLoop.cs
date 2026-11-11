namespace PowerLoom.Domain.Tasks.Models;

// Where a flow task stands in its loop (PowerLoom Flow, loops): the round it belongs to of at most `Max`, and whether its agent is the
// one deciding whether to go another round (its call back into the loop's entry). In the last round the decider may only hand on
// to the step after the loop, or stop. Set by the flow engine; packages/core runConfig.ts reads it.
public sealed record RunConfigLoop(int Round, int Max, bool Decider);
