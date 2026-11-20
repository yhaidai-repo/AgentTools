using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Repos;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The agent picks the repos; the user confirms its guesses (user decision 2026-09-27), but not the repos a vault project's index names
// (user decision 2026-10-02). Recorded per PBI in pbi_repo: research clones only documented and confirmed repos, and a repo the user
// confirmed stays confirmed in later refinements. The decisions here (the question's key, the open questions it replaces) are made on
// the database as it is when the step writes.
public sealed class RepoConfirmationOutputHandler : IRunOutputHandler
{
    private const string Actor = "agent:refinement";
    private static readonly string[] Pending = ["open", "in-progress", "blocked"];

    public string Kind => "repo-confirmation";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<RepoConfirmationOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;
        var vault = await context.Db.WorkItems.AsNoTracking().Where(row => row.AdoId == request.PbiId).Select(row => row.Vault).SingleOrDefaultAsync(cancellation);

        if (vault is null)
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"PBI-{request.PbiId} isn't in PowerLoom."));

        var picked = await RepoCatalog.FindAsync(context.Db, vault, request.Names, cancellation);

        await RecordPicksAsync(context.Db, request, picked, cancellation);

        var asked = await AskAsync(context, request, picked, cancellation);

        return Outcome<AppliedOutput>.Success(new AppliedOutput(new { questionId = asked }, asked is null ? [] : [asked]));
    }

    // A new pick replaces the earlier guesses; repos the user confirmed are kept.
    private static async Task RecordPicksAsync(PowerLoomDbContext db, RepoConfirmationOutput request, List<Repo> picked, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlAsync($"delete from pbi_repo where pbi_id = {request.PbiId} and source <> 'user-confirmed'", cancellation);

        foreach (var repo in picked)
        {
            var source = request.Documented.ContainsKey(repo.Name.ToLowerInvariant()) ? "vault-documented" : "agent-assumed";

            await db.Database.ExecuteSqlAsync($"insert into pbi_repo(pbi_id, repo_id, source) values ({request.PbiId}, {repo.Id}, {source}::repo_source) on conflict do nothing", cancellation);
        }
    }

    private static async Task<string?> AskAsync(OutputContext context, RepoConfirmationOutput request, List<Repo> picked, CancellationToken cancellation)
    {
        var db = context.Db;
        var toAsk = await db.PbiRepos.Include(row => row.Repo).Where(row => row.PbiId == request.PbiId && row.Source == RepoSource.AgentAssumed).Select(row => row.Repo).ToListAsync(cancellation);

        if (toAsk.Count == 0)
            return await DismissWithoutQuestionAsync(context, request.PbiId, cancellation);

        var key = $"repos:{string.Join(",", toAsk.Select(row => row.Name).Order(StringComparer.Ordinal))}";
        var earlier = await StatusWithKeyAsync(db, request.PbiId, key, cancellation);

        if (earlier is not null)
            return await SettleEarlierAsync(db, request.PbiId, earlier, cancellation);

        var question = await QuestionAsync(context, request, toAsk, picked, key, cancellation);
        var repoIds = toAsk.Select(row => row.Id).ToArray();

        await db.Database.ExecuteSqlAsync($"update pbi_repo set question_id = {question} where pbi_id = {request.PbiId} and repo_id = any({repoIds})", cancellation);
        await DismissOpenQuestionsAsync(context, request.PbiId, question, $"Replaced by {question} (the repo list changed).", cancellation);

        return question;
    }

    private static async Task<string?> DismissWithoutQuestionAsync(OutputContext context, int pbiId, CancellationToken cancellation)
    {
        await DismissOpenQuestionsAsync(context, pbiId, null, "Not needed any more: the vault documents the PBI's repos, or you confirmed them.", cancellation);

        return null;
    }

    // The user already answered or dismissed a question on exactly these guesses (one item per key): they aren't asked again, and
    // they aren't kept as unconfirmed guesses either. A question still pending already asks about them.
    private static async Task<string?> SettleEarlierAsync(PowerLoomDbContext db, int pbiId, string earlier, CancellationToken cancellation)
    {
        if (!Pending.Contains(earlier))
            await db.Database.ExecuteSqlAsync($"delete from pbi_repo where pbi_id = {pbiId} and source = 'agent-assumed'", cancellation);

        return null;
    }

    private static async Task<string?> StatusWithKeyAsync(PowerLoomDbContext db, int pbiId, string key, CancellationToken cancellation)
    {
        var statuses = await db.Database.SqlQuery<string>($"select status::text as \"Value\" from local_item where pbi_id = {pbiId} and data->>'key' = {key}").ToListAsync(cancellation);

        return statuses.FirstOrDefault();
    }

    private static async Task<string> QuestionAsync(OutputContext context, RepoConfirmationOutput request, List<Repo> toAsk, List<Repo> picked, string key, CancellationToken cancellation)
    {
        var fromVault = picked.Where(row => request.Documented.ContainsKey(row.Name.ToLowerInvariant())).Select(row => $"{row.Name} ({request.Documented[row.Name.ToLowerInvariant()]})").ToList();
        var vaultNote = fromVault.Count > 0 ? $" Already known from the vault: {string.Join(", ", fromVault)}." : "";
        var text = $"Confirm repos for PBI-{request.PbiId}: {string.Join(", ", toAsk.Select(row => row.Name))}";
        var data = JsonSerializer.SerializeToElement(new { why = $"Research and planning clone only confirmed repos.{vaultNote}", options = new[] { "Confirm", "Correct the list: answer with the repos to use, comma-separated" }, key });
        var link = await RunTaskLinkOfAsync(context, cancellation);
        var spec = new ItemSpec(null, "Q", request.PbiId, "question", null, link.TaskId, text.Length > 120 ? text[..120] : text, "open", "human", text, data, false, context.RunId > 0, false, null, null, null, null, null, false, link.FlowExecutionId);

        return (await ItemWriter.WriteAsync(context, spec, cancellation)).Id!;
    }

    // The question belongs to the task the run works for and, through it, to that task's flow execution, so the Tasks page shows it in the run's group.
    private static async Task<RunTaskLink> RunTaskLinkOfAsync(OutputContext context, CancellationToken cancellation)
    {
        if (context.RunId <= 0)
            return RunTaskLink.None;

        var db = context.Db;
        var link = await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == context.RunId && run.ItemId != null)
            .Select(run => new RunTaskLink(run.ItemId, db.LocalItems.Where(item => item.Id == run.ItemId).Select(item => item.FlowExecutionId).FirstOrDefault()))
            .FirstOrDefaultAsync(cancellation);

        return link ?? RunTaskLink.None;
    }

    private static async Task DismissOpenQuestionsAsync(OutputContext context, int pbiId, string? keepId, string resolution, CancellationToken cancellation)
    {
        var older = await context.Db.LocalItems.FromSql($"select * from local_item where pbi_id = {pbiId} and status in ('open', 'in-progress') and data->>'key' like 'repos:%'").ToListAsync(cancellation);

        foreach (var question in older.Where(row => row.Id != keepId))
        {
            question.Resolution = resolution;
            await ItemStatusChange.SetAsync(context.Db, question, ItemStatus.Dismissed, Actor, context.RunId, cancellation);
        }
    }
}
