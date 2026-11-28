using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Replies;

// Who may call the reply endpoints. The actor header is the caller's own claim behind the shared service token, as for a fact proposal
// (FactProposalGuard), and so is the run id: this is the server's second check after the tool's (a run's approval, a chat person's yes).
public sealed class MailReplyCallers(PowerLoomDbContext db)
{
    private const string AgentPrefix = "agent:";

    public static Outcome<string> NamedActorOf(string? actor)
    {
        if (string.IsNullOrWhiteSpace(actor))
            return Refused(Problem.Forbidden($"Say who replies in the {FactProposalGuard.ActorHeader} header."));

        return Outcome<string>.Success(actor);
    }

    /// <summary>The actor who may send a reply now: an agent only through a run, and a run only while its task's approval is auto.</summary>
    public async Task<Outcome<string>> SenderOfAsync(string? actor, long? runId, CancellationToken cancellation)
    {
        var named = NamedActorOf(actor);

        if (!named.Ok)
            return named;

        var problem = runId is null ? AgentWithoutRunProblemOf(named.Value) : await RunProblemAsync(runId.Value, cancellation);

        return problem is null ? named : Refused(problem);
    }

    private static Problem? AgentWithoutRunProblemOf(string actor)
    {
        return actor.StartsWith(AgentPrefix, StringComparison.OrdinalIgnoreCase) ? Problem.Forbidden("An agent sends a mail reply only from a run: name the run.") : null;
    }

    private async Task<Problem?> RunProblemAsync(long runId, CancellationToken cancellation)
    {
        var data = await db.AgentRuns.AsNoTracking().Where(run => run.Id == runId).Select(run => run.Item!.Data).SingleOrDefaultAsync(cancellation);

        return RunConfigs.IsAuto(data) ? null : Problem.Forbidden($"RUN-{runId} can't send a mail reply: only a run whose task's approval is auto sends; any other proposes it.");
    }

    private static Outcome<string> Refused(Problem problem) => Outcome<string>.Failure(problem);
}
