using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.CreateTask.Models;

// A task the user creates (user decision 2026-10-14): a task type (its action), an optional PBI and what to do; the PBI's acceptance criteria are the only ones. `Pbi` is a link or an
// id (optional for research); `Repos` apply to research without a PBI. `Actor` for status_history ("human", a CLI).
// `RunConfig` sets what the run may create and whether it waits for approval (data.runConfig); left out, the defaults apply.
// `Model` and `Effort` set the model its runs use instead of its agent's (data.runModel); left out, the agent's applies.
// `PcCheckout` names a checkout on the PC under the repos folder that Better Review and Autotest read read-only (data.pcCheckout).
// `FlowId`: the task is for that flow, which starts next (New task → Create and run): it goes to the agent of the flow's first node
// and waits blocked until the flow claims it, so no dispatch runs it outside the flow.
// `Priority`: 1 (highest) to 5; left out, the task has none.
public sealed record CreateTaskRequest(string Vault, string Type, string Title, string Description, string? Pbi, List<string>? Repos, string? Actor, RunConfig? RunConfig = null, string? FlowId = null, string? Model = null, string? Effort = null, string? PcCheckout = null, int? Priority = null);
