using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Repos;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Vaults;
using System.Text.Json;

namespace PowerLoom.Features.Tasks.CreateTask;

// Tasks the user creates (user decision 2026-10-14): any enabled agent that takes the type works on it, like the tasks
// agents create for each other. The description is the body, the one instruction; a task has no acceptance criteria of its
// own: the PBI's apply (plan AB).
public sealed class TaskCreation(PowerLoomDbContext db, CustomTaskTypes customTypes)
{
    public const int TitleMax = 120;
    public const int TextMax = 4_000;

    // An implementation or a fix task may carry a long note: the fix task of a review lists every open comment with its answer.
    public const int ImplementTextMax = 20_000;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // Refinement and planning run once per PBI at a time, as the pipeline creates them; research comes in numbers. Refinement,
    // planning, research and test also work on a task without a PBI (PowerLoom Flow without Azure DevOps): they keep their PBI prefix,
    // numbered across the app; research keeps the GT prefix. The vault review works on the task's vault (user decision 2026-10-18).
    //
    // One open Management task per type per PBI (OnePerPbi); the tasks a flow makes neither count nor are counted (AgentTasks.OpenTasks
    // ignores them), so a flow's task is never held by a Management one and never holds it.
    //
    // The types are the actions of TaskActions that have a rule here (all eight), then the system ones. Implement, review and
    // demonstrate are the ones whose inputs a task made here may lack: an implement task builds a plan a person reviewed, a review
    // task reviews the pull request it names and a demonstration task carries its input block (the task_create command checks that
    // at creation). Their agents block such a task with the reason before a run starts (the writers' inputProblem), they never
    // fail one. They have no pipeline stage, so their ids are XT-<pbi>-001 or XT-001, as the flow engine numbers them.
    private static readonly IReadOnlyDictionary<string, UserTaskType> Rules = new Dictionary<string, UserTaskType>
    {
        [ItemKinds.Refinement] = new("refinement", ItemKinds.Refinement, PbiUse.Optional, OnePerPbi: true, NoPbiPrefix: "RT"),
        [ItemKinds.Research] = new("research", ItemKinds.Research, PbiUse.Optional, OnePerPbi: false, NoPbiPrefix: "GT"),
        [ItemKinds.Planning] = new("planning", ItemKinds.Planning, PbiUse.Optional, OnePerPbi: true, NoPbiPrefix: "DT"),
        [ItemKinds.Implement] = new("implement", ItemKinds.Implement, PbiUse.Required, OnePerPbi: false, NoPbiPrefix: "XT"),
        [ItemKinds.Test] = new("test", ItemKinds.Test, PbiUse.Optional, OnePerPbi: false, NoPbiPrefix: "TT"),
        [ItemKinds.Review] = new("review", ItemKinds.Review, PbiUse.Optional, OnePerPbi: false, NoPbiPrefix: "XT"),
        [ItemKinds.Demonstration] = new("demonstration", ItemKinds.Demonstration, PbiUse.Optional, OnePerPbi: false, NoPbiPrefix: "XT"),
        [ItemKinds.Docs] = new("docs", ItemKinds.Docs, PbiUse.None, OnePerPbi: false, NoPbiPrefix: "WT"),
        [ItemKinds.Fix] = new("fix", ItemKinds.Fix, PbiUse.Required, OnePerPbi: false, NoPbiPrefix: "XT"),
        [ItemKinds.VaultReview] = new("vault-review", ItemKinds.VaultReview, PbiUse.None, OnePerPbi: false, NoPbiPrefix: "VR"),
    };

    public static readonly IReadOnlyList<UserTaskType> Types = TaskActions.All.Select(action => action.Kind).Concat(TaskActions.SystemKinds).Where(Rules.ContainsKey).Select(kind => Rules[kind]).ToList();

    public static string OpenTaskLockKey(int pbiId, string kind) => $"open-task:{pbiId}:{kind}";

    public async Task<Outcome<CreatedTask>> CreateAsync(NewTask task, CancellationToken cancellation)
    {
        var types = await TypesAsync(cancellation);
        var type = TypeOf(types, task);

        if (type is null)
            return Outcome<CreatedTask>.Failure(UnknownType(task, types));

        await using var ownTransaction = await LockOneOpenTaskAsync(task, type, cancellation);

        var problem = await TypeProblemAsync(task, type, cancellation) ?? (IsFlowTask(task) ? null : await OpenTaskProblemAsync(task, type, cancellation));

        if (problem is not null)
            return Outcome<CreatedTask>.Failure(problem);

        var id = await NextIdAsync(task, type, cancellation);

        db.LocalItems.Add(new LocalItem { Id = id, Kind = type.Kind, PbiId = task.PbiId, Vault = task.Vault, Title = task.Title.Trim(), Status = StatusOf(task), Assignee = AssigneeOf(task), Body = task.Description.Trim(), Data = DataOf(task, type), HeldBy = HeldByOf(task), Priority = (short?)task.Priority });
        await db.SaveChangesAsync(cancellation);

        if (ownTransaction is not null)
            await ownTransaction.CommitAsync(cancellation);

        return Outcome<CreatedTask>.Success(new CreatedTask(id, task.PbiId));
    }

    // The open-task check and the insert must not interleave with another creation of the type on the PBI: the advisory lock holds
    // until the transaction ends, the caller's when there is one.
    private async Task<IDbContextTransaction?> LockOneOpenTaskAsync(NewTask task, UserTaskType type, CancellationToken cancellation)
    {
        if (IsFlowTask(task) || task.PbiId is null || !type.OnePerPbi)
            return null;

        var ownTransaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({OpenTaskLockKey(task.PbiId.Value, type.Kind)}, 0))", cancellation);

        return ownTransaction;
    }

    private static bool IsFlowTask(NewTask task) => task.ForFlow || task.HeldFor is not null;

    // A task held for a flow is pinned to the flow's first agent, as the flow's claim would pin it, and blocked: the dispatcher
    // starts pinned tasks too, but only open ones.
    private static ItemStatus StatusOf(NewTask task) => task.HeldFor is null ? ItemStatus.Open : ItemStatus.Blocked;

    private static string AssigneeOf(NewTask task) => AgentStages.AssigneeOf(task.HeldFor?.AgentId ?? task.PinnedAgent ?? AgentStages.AnyAgentId);

    private static string HeldByOf(NewTask task) => task.HeldFor is null ? "[]" : JsonSerializer.Serialize(new[] { task.HeldFor.Reason }, Json);

    // A fix task is made from a review's open comments (review_createFixTask, the review page): a task form or a schedule would make one without them.
    public static Problem? FromFormProblem(NewTask task) => TaskActions.StartedByHand.Contains(task.Type) ? Problem.Invalid($"A {task.Type} task is made from a review's open comments (review_createFixTask), not from the task form or a schedule.") : null;

    // Everything but a waiting task of the same type on the PBI: a schedule is saved before its ticks meet one.
    public async Task<Problem?> ProblemAsync(NewTask task, CancellationToken cancellation)
    {
        var fromForm = FromFormProblem(task);

        if (fromForm is not null)
            return fromForm;

        var types = await TypesAsync(cancellation);
        var type = TypeOf(types, task);

        return type is null ? UnknownType(task, types) : await TypeProblemAsync(task, type, cancellation);
    }

    private static Problem UnknownType(NewTask task, IReadOnlyList<UserTaskType> types) => Problem.Invalid($"Unknown task type {task.Type}; one of: {string.Join(", ", types.Where(known => !TaskActions.StartedByHand.Contains(known.Kind)).Select(known => known.Name))}.");

    private async Task<Problem?> TypeProblemAsync(NewTask task, UserTaskType type, CancellationToken cancellation) => FieldsProblem(task, type) ?? await ContextProblemAsync(task, type, cancellation);

    // The built-in types, then the ones of their own that agents created in the UI handle (user decision 2026-10-24).
    private async Task<IReadOnlyList<UserTaskType>> TypesAsync(CancellationToken cancellation)
    {
        var custom = await customTypes.ListAsync(cancellation);

        return Types.Concat(custom).ToList();
    }

    private static UserTaskType? TypeOf(IReadOnlyList<UserTaskType> types, NewTask task) => types.FirstOrDefault(candidate => candidate.Name == task.Type);

    private static Problem? FieldsProblem(NewTask task, UserTaskType type)
    {
        return LengthProblem("Title", task.Title, TitleMax)
            ?? LengthProblem("Description", task.Description, TextMaxOf(type.Kind))
            ?? RunConfigProblem(task)
            ?? TaskPriorities.ProblemOf(task.Priority)
            ?? PbiProblem(task, type);
    }

    private static Problem? RunConfigProblem(NewTask task)
    {
        var problem = task.RunConfig is null ? null : RunConfigs.ProblemOf(task.RunConfig);

        return problem is null ? null : Problem.Invalid(problem);
    }

    public static int TextMaxOf(string kind) => kind is ItemKinds.Implement or ItemKinds.Fix ? ImplementTextMax : TextMax;

    internal static Problem? LengthProblem(string field, string text, int max)
    {
        var length = text.Trim().Length;

        return length is 0 || length > max ? Problem.Invalid($"{field}: 1 to {max} characters required.") : null;
    }

    // For the callers that create tasks without this service (the flow engine): refuses a kind that needs a PBI when there is none.
    public async Task<Problem?> MissingPbiProblemAsync(string kind, int? pbiId, CancellationToken cancellation)
    {
        var type = (await TypesAsync(cancellation)).FirstOrDefault(candidate => candidate.Kind == kind);

        return type is null ? null : MissingPbiProblem(type, pbiId);
    }

    // "A research task", "An implement task".
    private static string AWithArticle(string name) => "aeiou".Contains(char.ToLowerInvariant(name[0])) ? $"An {name}" : $"A {name}";

    private static Problem? PbiProblem(NewTask task, UserTaskType type)
    {
        var missing = MissingPbiProblem(type, task.PbiId);

        if (missing is not null)
            return missing;

        return type.Pbi == PbiUse.None && task.PbiId is not null ? Problem.Invalid($"{AWithArticle(type.Name)} task takes no PBI.") : ReviewTargetProblem(task, type);
    }

    // A review made here reviews a PBI's work branch or a PC checkout's branch; a flow's review gets its pull request when it is queued.
    private static Problem? ReviewTargetProblem(NewTask task, UserTaskType type)
    {
        if (type.Kind != ItemKinds.Review || IsFlowTask(task) || task.PbiId is not null)
        {
            return null;
        }

        if (task.PcCheckout is null)
        {
            return Problem.Invalid("A review task reviews a PBI's work branch or a PC checkout: give pbi or pcCheckout.");
        }

        return task.Repos.Count == 0 ? Problem.Invalid("A review of a PC checkout without a PBI needs the repo it belongs to: give repos.") : null;
    }

    private static Problem? MissingPbiProblem(UserTaskType type, int? pbiId)
    {
        return type.Pbi == PbiUse.Required && pbiId is null ? Problem.Invalid($"{AWithArticle(type.Name)} task needs a PBI.") : null;
    }

    // Each type is checked against what it works on: its PBI, or the repos it may read.
    private async Task<Problem?> ContextProblemAsync(NewTask task, UserTaskType type, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(task.Vault, cancellation))
            return Problem.NotFound($"{task.Vault} isn't an active vault.");
        if (task.PbiId is not null)
            return await PbiProblemAsync(task.Vault, task.PbiId.Value, cancellation);

        var unknownRepos = await RepoCatalog.UnknownReposProblemAsync(db, task.Vault, task.Repos, cancellation);

        return unknownRepos is null ? null : Problem.Invalid(unknownRepos);
    }

    private async Task<Problem?> PbiProblemAsync(string vault, int adoId, CancellationToken cancellation)
    {
        var isInVault = await db.WorkItems.AsNoTracking().AnyAsync(row => row.AdoId == adoId && row.Vault == vault, cancellation);

        return isInVault ? null : Problem.NotFound($"PBI-{adoId} isn't in {vault}.");
    }

    private async Task<Problem?> OpenTaskProblemAsync(NewTask task, UserTaskType type, CancellationToken cancellation)
    {
        if (task.PbiId is null || !type.OnePerPbi)
            return null;

        var open = await AgentTasks.OpenTaskIdAsync(db, type.Kind, task.PbiId.Value, cancellation);

        return open is null ? null : Problem.Conflict($"{open} is still open on PBI-{task.PbiId}.");
    }

    // PBI tasks are numbered per PBI like the pipeline's; a type that needs a PBI always has one here. A type without a
    // pipeline stage (an agent's own type) keeps its prefix on a PBI too: XT-<pbi>-001.
    private Task<string> NextIdAsync(NewTask task, UserTaskType type, CancellationToken cancellation)
    {
        if (task.PbiId is null)
            return ItemIds.NextGlobalAsync(db, type.NoPbiPrefix!, cancellation);

        return ItemIds.NextAsync(db, AgentStages.PbiPrefixOf(type.Kind) ?? type.NoPbiPrefix!, task.PbiId.Value, cancellation);
    }

    // A schedule's task carries the schedule, so its next tick sees it still waiting; a task with a run config carries it.
    private static string DataOf(NewTask task, UserTaskType type)
    {
        var data = type.Kind == ItemKinds.Docs ? DocsData(task) : AgentData(task);

        data[ItemData.CreatedBy] = task.CreatedBy;

        if (task.RunConfig is not null)
            data[RunConfigs.Key] = RunConfigs.ToElement(task.RunConfig);

        if (task.RunModel is not null)
            data[RunModels.Key] = RunModels.ToElement(task.RunModel);

        if (task.HeldFor is not null)
            data[FlowTasks.HeldFor] = task.HeldFor.FlowId;

        if (task.ScheduleId is not null)
        {
            data["scheduleId"] = task.ScheduleId;
            data["key"] = ScheduleKeys.Of(task.ScheduleId.Value);
        }

        return JsonSerializer.Serialize(data, Json);
    }

    private static Dictionary<string, object?> AgentData(NewTask task)
    {
        var data = new Dictionary<string, object?> { ["repos"] = task.PbiId is null ? task.Repos : Array.Empty<string>() };

        if (task.PcCheckout is not null)
        {
            data[PcCheckouts.Key] = task.PcCheckout;
        }

        return data;
    }

    // The tech-writer's request task (user decision 2026-10-15): no note is named; the tech-writer finds the notes the
    // description is about, then updates or creates them as the vault's rules say.
    private static Dictionary<string, object?> DocsData(NewTask task)
    {
        return new() { ["key"] = $"request:{task.Vault}:user:{DateTime.UtcNow:O}", ["mode"] = "request", ["vault"] = task.Vault };
    }
}
