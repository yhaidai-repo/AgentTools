using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The hand-over task gets the branch, its worktree and the pull request description above what the agent wrote, so the
// person has them whatever the package says.
public sealed class HandOverNoteOutputHandler : IRunOutputHandler
{
    public string Kind => "hand-over-note";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<HandOverNoteOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var note = read.Value;
        var changed = await context.Db.Database.ExecuteSqlAsync($"update local_item set body = {note.Block} || E'\n\n' || coalesce(body, '') where id = {note.TaskId}", cancellation);

        return changed == 0 ? Outcome<AppliedOutput>.Failure(Problem.NotFound($"{note.TaskId} doesn't exist.")) : Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }
}
