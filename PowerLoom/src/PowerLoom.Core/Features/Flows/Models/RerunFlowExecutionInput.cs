namespace PowerLoom.Features.Flows.Models;

// Continue a failed, cancelled, done or running execution of `Vault`. A failed or cancelled one reopens its cancelled, failed and blocked
// steps (`NodeIds` stays empty), a running one its blocked steps between runs (FlowContinueSteps); a done one reopens the steps named in
// `NodeIds`. `StartOver` makes the reopened steps begin fresh (a Re-run of each) instead of continuing their last conversation.
public sealed record RerunFlowExecutionInput(string Vault, List<string>? NodeIds = null, bool StartOver = false);
