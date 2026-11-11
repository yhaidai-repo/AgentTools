namespace PowerLoom.Features.Flows.Models;

// Re-run a failed, cancelled or done execution of `Vault`. A failed or cancelled one reopens its cancelled, failed and blocked
// steps (`NodeIds` stays empty); a done one reopens the steps named in `NodeIds`. `StartOver` makes the reopened steps begin
// fresh instead of continuing their last conversation.
public sealed record RerunFlowExecutionInput(string Vault, List<string>? NodeIds = null, bool StartOver = false);
