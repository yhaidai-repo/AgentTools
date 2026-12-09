using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Updates;

// PowerLoom's self-update (user decision 2026-11-27): a Windows scheduled task on the host (scripts/Update-PowerLoom.ps1)
// fetches the release branch every few minutes and reports here; the web's popup asks for an update, and the task's next
// check pulls the branch and redeploys after the agent runs in progress have finished. The containers never run git
// or Docker themselves.
public sealed partial class UpdateCoordinator(PowerLoomDbContext db, TimeProvider clock, ReplacedEditsStore replacedEdits)
{
    public const string Key = "update";
    public const string LockKey = "update-record";

    // Chat sessions report their end later and survive a restart, so an update doesn't wait for them (as deploy-web.ps1).
    private const string ChatStage = "chat";

    private const int MaxNoteSections = 3;
    private const int MaxNoteItems = 20;
    private const int MaxMessageLength = 2000;
    private const int MaxNewChoices = 20;
    private const int MaxChoiceTitleLength = 200;

    // install.ps1's own kinds: a profile of an app, a profile of an option, or something installed on the PC.
    private static readonly string[] ChoiceKinds = ["app", "option", "host"];

    public async Task<UpdateStatus> StatusAsync(CancellationToken cancellation)
    {
        var record = await ReadAsync(cancellation);

        return await StatusAsync(record, cancellation);
    }

    public async Task<UpdateStatus> DismissReplacedEditsAsync(CancellationToken cancellation)
    {
        await replacedEdits.DismissAsync(cancellation);

        return await StatusAsync(cancellation);
    }

    public async Task<Outcome<UpdateInstruction>> ReportCheckAsync(UpdateCheckReport report, CancellationToken cancellation)
    {
        var invalid = CheckProblem(report);

        if (invalid is not null)
            return Outcome<UpdateInstruction>.Failure(invalid);

        var (record, _) = await ChangeAsync(stored => ApplyCheck(stored, report), cancellation);

        return Outcome<UpdateInstruction>.Success(InstructionOf(record));
    }

    public async Task<Outcome<UpdateStatus>> RequestAsync(UpdateRequest? request, CancellationToken cancellation)
    {
        var (record, refusal) = await ChangeAsync(stored => ApplyRequest(stored, request), cancellation);

        if (refusal is not null)
            return Outcome<UpdateStatus>.Failure(refusal);

        return Outcome<UpdateStatus>.Success(await StatusAsync(record, cancellation));
    }

    public async Task<Outcome<UpdateStatus>> ReportProgressAsync(UpdateProgressReport report, CancellationToken cancellation)
    {
        if (report.Phase == UpdatePhase.Requested)
            return Outcome<UpdateStatus>.Failure(Problem.Invalid("Only the web requests an update."));

        var (record, _) = await ChangeAsync(stored => ApplyProgress(stored, report), cancellation);

        return Outcome<UpdateStatus>.Success(await StatusAsync(record, cancellation));
    }

    // The updater's reports and the user's request each read the stored update, change it and save it; one at a time, so a change is
    // never saved over what another wrote meanwhile. A refusal saves nothing.
    private async Task<(UpdateRecord Record, Problem? Refusal)> ChangeAsync(Func<UpdateRecord, Problem?> change, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({LockKey}, 0))", cancellation);

        var record = await ReadAsync(cancellation);
        var refusal = change(record);

        if (refusal is null)
            await SaveAsync(record, cancellation);

        await transaction.CommitAsync(cancellation);

        return (record, refusal);
    }

    private Problem? ApplyCheck(UpdateRecord record, UpdateCheckReport report)
    {
        var installsOffer = IsOfferInstalled(record, report);

        if (report.Problem is null)
        {
            SaveCheck(record, report);
        }
        else
        {
            SaveCheckProblem(record, report.Problem);
        }

        SettleStalePhase(record, installsOffer);

        return null;
    }

    private Problem? ApplyRequest(UpdateRecord record, UpdateRequest? request)
    {
        var refusal = RequestRefusal(record) ?? ChoiceRefusal(record, request?.Install);

        if (refusal is not null)
            return refusal;

        record.Install = ChosenNames(request?.Install);
        MoveTo(record, UpdatePhase.Requested, null);

        return null;
    }

    private Problem? ApplyProgress(UpdateRecord record, UpdateProgressReport report)
    {
        var finishesUpdate = record.Phase == UpdatePhase.Updating && report.Phase == UpdatePhase.Idle;

        MoveTo(record, report.Phase, Shorten(report.Message));

        if (finishesUpdate)
        {
            MarkOfferedReleaseInstalled(record);
        }

        return null;
    }

    private async Task<UpdateStatus> StatusAsync(UpdateRecord record, CancellationToken cancellation)
    {
        var runs = await CountRunsInProgressAsync(cancellation);
        var replaced = await replacedEdits.ListAsync(cancellation);

        return new UpdateStatus(
            record.CommitsBehind > 0,
            record.Branch,
            record.CurrentCommit,
            record.LatestCommit,
            record.CommitsBehind,
            record.ReleaseNotes,
            record.CheckedAt,
            record.CheckProblem,
            record.CheckProblemSince,
            record.Phase,
            record.Message,
            record.PhaseChangedAt,
            runs,
            replaced,
            record.NewChoices,
            record.LatestVersion);
    }

    private Task<int> CountRunsInProgressAsync(CancellationToken cancellation)
    {
        return db.AgentRuns.CountAsync(run => run.Outcome == RunOutcome.Running && run.Stage != ChatStage, cancellation);
    }

    private static Problem? CheckProblem(UpdateCheckReport report)
    {
        if (string.IsNullOrWhiteSpace(report.Branch))
            return Problem.Invalid("The release branch is missing.");

        if (report.Problem is not null)
            return string.IsNullOrWhiteSpace(report.Problem) ? Problem.Invalid("A failed check needs its reason.") : null;

        if (!IsCommit(report.CurrentCommit) || !IsCommit(report.LatestCommit))
            return Problem.Invalid("The current and latest commits must be git commit ids.");

        return report.CommitsBehind < 0 ? Problem.Invalid("The number of new commits can't be negative.") : null;
    }

    private static bool IsCommit(string? value) => value is not null && CommitId().IsMatch(value);

    private void SaveCheck(UpdateRecord record, UpdateCheckReport report)
    {
        record.Branch = report.Branch!.Trim();
        record.CurrentCommit = report.CurrentCommit;
        record.LatestCommit = report.LatestCommit;
        record.LatestVersion = string.IsNullOrWhiteSpace(report.LatestVersion) ? null : report.LatestVersion.Trim();
        record.CommitsBehind = report.CommitsBehind;
        record.ReleaseNotes = LimitNotes(report.ReleaseNotes ?? []);
        record.NewChoices = report.CommitsBehind > 0 ? LimitChoices(report.NewChoices ?? []) : [];
        record.CheckedAt = clock.GetUtcNow().UtcDateTime;
        record.CheckProblem = null;
        record.CheckProblemSince = null;
    }

    // The updater sends at most this much; a report with more (a hand-made one) is cut the same way.
    private static List<ReleaseNoteSection> LimitNotes(IReadOnlyList<ReleaseNoteSection> sections)
    {
        var itemsLeft = MaxNoteItems;
        var limited = new List<ReleaseNoteSection>();

        foreach (var section in sections.Take(MaxNoteSections))
        {
            var items = (section.Items ?? []).Take(itemsLeft).ToList();

            itemsLeft -= items.Count;
            limited.Add(section with { Items = items });
        }

        return limited.Where(section => section.Items.Count > 0).ToList();
    }

    // Only what install.ps1 could apply: a name it knows how to write, a kind it has, a title that fits the popup.
    private static List<InstallChoice> LimitChoices(IReadOnlyList<InstallChoice> choices)
    {
        return choices
            .Where(IsChoice)
            .DistinctBy(choice => choice.Name)
            .Take(MaxNewChoices)
            .Select(choice => choice with { Title = choice.Title.Trim() })
            .ToList();
    }

    private static bool IsChoice(InstallChoice? choice)
    {
        return choice is not null
            && ChoiceName().IsMatch(choice.Name ?? "")
            && !string.IsNullOrWhiteSpace(choice.Title)
            && choice.Title.Length <= MaxChoiceTitleLength
            && ChoiceKinds.Contains(choice.Kind);
    }

    private static UpdateInstruction InstructionOf(UpdateRecord record)
    {
        var isRequested = record.Phase == UpdatePhase.Requested;

        return new UpdateInstruction(isRequested, isRequested ? record.Install : []);
    }

    // A name that isn't one of the new choices the last check offered is refused, so nothing but an offered choice is installed.
    private static Problem? ChoiceRefusal(UpdateRecord record, IReadOnlyList<string>? install)
    {
        var offered = record.NewChoices.Select(choice => choice.Name).ToHashSet();
        var unknown = ChosenNames(install).Where(name => !offered.Contains(name)).ToList();

        return unknown.Count == 0 ? null : Problem.Invalid($"{string.Join(", ", unknown)} isn't a new choice of this release.");
    }

    private static List<string> ChosenNames(IReadOnlyList<string>? install)
    {
        return (install ?? []).Select(name => name?.Trim().ToLowerInvariant() ?? "").Where(name => name.Length > 0).Distinct().ToList();
    }

    // The last good check's commits stay: a fetch that fails offline doesn't make an offered update disappear.
    private void SaveCheckProblem(UpdateRecord record, string problem)
    {
        var now = clock.GetUtcNow().UtcDateTime;

        record.CheckedAt = now;
        record.CheckProblem = Shorten(problem);
        record.CheckProblemSince ??= now;
    }

    // The update finished but its idle report was lost: the check already runs on the release the update was offered.
    private static bool IsOfferInstalled(UpdateRecord record, UpdateCheckReport report)
    {
        return record.Phase == UpdatePhase.Updating && report.Problem is null && report.CurrentCommit == record.LatestCommit;
    }

    private static string ShortCommit(string commit) => commit[..Math.Min(7, commit.Length)];

    // The updater runs one check or update at a time (its lock, scripts/Deployment.UpdateWorker.ps1) and reports no check
    // while it updates, so a check that still finds Updating means the last update was cut off (the PC restarted, the
    // updater was stopped). A request or a failure with nothing left to pull (someone deployed by hand) is over.
    private void SettleStalePhase(UpdateRecord record, bool installsOffer)
    {
        if (installsOffer)
        {
            MoveTo(record, UpdatePhase.Idle, $"Updated to {ShortCommit(record.CurrentCommit!)}.");
            record.ReleaseNotes = [];
            ClearChoices(record);
        }
        else if (record.Phase == UpdatePhase.Updating)
        {
            MoveTo(record, UpdatePhase.Failed, "The update stopped before it finished (the PC restarted or the updater was stopped). Try again.");
        }
        else if ((record.Phase is UpdatePhase.Requested or UpdatePhase.Failed) && record.CommitsBehind == 0)
        {
            MoveTo(record, UpdatePhase.Idle, null);
            ClearChoices(record);
        }
    }

    // The updater's final check can be lost (and the main branch's updater sends no field saying what it installed), so
    // a finished update clears the offer itself: the popup must not offer again what was just installed, until a check says so.
    private static void MarkOfferedReleaseInstalled(UpdateRecord record)
    {
        record.CurrentCommit = record.LatestCommit ?? record.CurrentCommit;
        record.CommitsBehind = 0;
        record.ReleaseNotes = [];
        ClearChoices(record);
    }

    // What was offered and what was ticked belong to one release: once it is installed neither is left.
    private static void ClearChoices(UpdateRecord record)
    {
        record.NewChoices = [];
        record.Install = [];
    }

    private static Problem? RequestRefusal(UpdateRecord record)
    {
        if (record.Phase is UpdatePhase.Requested or UpdatePhase.Updating)
            return Problem.Conflict("An update is already in progress.");

        return record.CommitsBehind == 0 ? Problem.Conflict("PowerLoom is up to date.") : null;
    }

    private void MoveTo(UpdateRecord record, UpdatePhase phase, string? message)
    {
        record.Phase = phase;
        record.Message = message;
        record.PhaseChangedAt = clock.GetUtcNow().UtcDateTime;
    }

    private static string? Shorten(string? message)
    {
        var text = message?.Trim();

        if (string.IsNullOrEmpty(text))
            return null;

        return text.Length <= MaxMessageLength ? text : text[..MaxMessageLength];
    }

    private async Task<UpdateRecord> ReadAsync(CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<UpdateRecord>(db, Key, cancellation) ?? new UpdateRecord();
    }

    private Task SaveAsync(UpdateRecord record, CancellationToken cancellation) => GlobalSettings.SaveAsync(db, Key, record, cancellation);

    // Abbreviated or full ids of SHA-1 (40) and SHA-256 (64) repositories.
    [GeneratedRegex("^[0-9a-f]{7,64}$")]
    private static partial Regex CommitId();

    // A choice name as install.ps1 writes it into COMPOSE_PROFILES.
    [GeneratedRegex("^[a-z][a-z0-9-]{0,39}$")]
    private static partial Regex ChoiceName();
}
