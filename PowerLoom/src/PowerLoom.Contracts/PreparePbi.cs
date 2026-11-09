namespace PowerLoom.Contracts;

// Prepare a PBI for a pipeline stage: its note from the vault template and a task of `TaskType` (refinement by default,
// also for a PBI already in the pipeline: a re-refinement; "planning" queues the planning agent). `Actor` is who asked,
// for status_history ("human", "dispatch"). `Mode` says what of that is done (PrepareMode).
public sealed record PreparePbi(string Vault, int AdoId, string Actor, string TaskType = "refinement", PrepareMode Mode = PrepareMode.Full) : IVaultScoped;
