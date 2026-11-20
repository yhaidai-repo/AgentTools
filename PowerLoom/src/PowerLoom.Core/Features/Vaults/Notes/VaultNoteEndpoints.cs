using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Vaults.Notes.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Vaults.Notes;

// The agent-runner writes the notes of a vault through these (single write API, stage 3): the tech-writer's merges and draft
// removals, the vault review's edits and trashing, the SQL snapshot's files. Paths are relative to the vault and refused when they
// would leave it or name a file that is the vault's own (see VaultNoteGuard).
public static class VaultNoteEndpoints
{
    // A snapshot's data script is one file in one body; the default limit (30 MB) is below what a large table makes.
    public const long MaxBodyBytes = 256L * 1024 * 1024;

    // Runs before every endpoint here: the vault must be one PowerLoom still works with.
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePost("/api/vaults/{vault}/notes/write")]
    [RequestSizeLimit(MaxBodyBytes)]
    public static async Task<Results<Ok<NoteChanged>, ProblemHttpResult>> Write(string vault, NoteContentRequest request, VaultNotes notes, CancellationToken cancellation) =>
        (await notes.WriteAsync(vault, request.Path, request.Content, request.CreateOnly, cancellation)).ToResult();

    [WolverinePost("/api/vaults/{vault}/notes/trash")]
    public static async Task<Results<Ok<NoteChanged>, ProblemHttpResult>> Trash(string vault, NotePathRequest request, VaultNotes notes, CancellationToken cancellation) =>
        (await notes.TrashAsync(vault, request.Path, cancellation)).ToResult();

    [WolverinePost("/api/vaults/{vault}/notes/delete-draft")]
    public static async Task<Results<Ok<NoteChanged>, ProblemHttpResult>> DeleteDraft(string vault, NotePathRequest request, VaultNotes notes, CancellationToken cancellation) =>
        (await notes.DeleteDraftAsync(vault, request.Path, cancellation)).ToResult();
}
