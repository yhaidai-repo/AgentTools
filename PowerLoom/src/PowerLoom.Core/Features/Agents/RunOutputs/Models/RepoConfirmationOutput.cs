namespace PowerLoom.Features.Agents.RunOutputs.Models;

// Refinement's repo choice: the picks replace the earlier guesses (confirmed ones stay) and the guesses still unconfirmed become one
// question, asked once per key. `Documented` maps a lower-case repo name to the vault project that names it (it needs no confirmation).
public sealed record RepoConfirmationOutput(int PbiId, List<string> Names, Dictionary<string, string> Documented);
