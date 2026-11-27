using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.CreateTask;

// Tasks → New task → Task… (user decision 2026-10-14). A task on a PBI updates its status and notes; the dispatcher
// starts it on the next schedule of an agent that takes its type.
public static class CreateTaskEndpoint
{
    private const string DefaultActor = "human";

    [WolverinePost("/api/tasks")]
    public static async Task<Results<Ok<CreatedTask>, ProblemHttpResult>> Post(CreateTaskRequest request, TaskCreation creation, PowerLoomDbContext db, IMessageBus bus, IOptions<ChatOptions> chat, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(request.Vault, cancellation))
            return Problem.NotFound($"{request.Vault} isn't a vault.").ToProblemResult();

        var task = await NewTaskOfAsync(request, chat.Value.ReposRoot, db, cancellation);

        if (!task.Ok)
            return task.Problem.ToProblemResult();

        var fromForm = TaskCreation.FromFormProblem(task.Value);

        if (fromForm is not null)
            return fromForm.ToProblemResult();

        var created = await creation.CreateAsync(task.Value, cancellation);

        if (!created.Ok)
            return created.Problem.ToProblemResult();

        await PbiChanges.PublishItemAsync(db, bus, created.Value.PbiId, created.Value.Id, ActorOf(request), cancellation);

        return TypedResults.Ok(created.Value);
    }

    private static async Task<Outcome<NewTask>> NewTaskOfAsync(CreateTaskRequest request, string reposRoot, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var task = NewTaskOf(request, reposRoot);

        return task.Ok ? await HeldForFlowAsync(request, task.Value, db, cancellation) : task;
    }

    private static async Task<Outcome<NewTask>> HeldForFlowAsync(CreateTaskRequest request, NewTask task, PowerLoomDbContext db, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(request.FlowId))
            return Outcome<NewTask>.Success(task);

        var hold = await FlowHolds.OfAsync(db, request.Vault, request.FlowId.Trim(), cancellation);

        return hold.Ok ? Outcome<NewTask>.Success(task with { HeldFor = hold.Value }) : Outcome<NewTask>.Failure(hold.Problem);
    }

    private static Outcome<NewTask> NewTaskOf(CreateTaskRequest request, string reposRoot)
    {
        var pbiProblem = OptionalPbi.Parse(request.Pbi, out var pbiId);

        if (pbiProblem is not null)
            return Outcome<NewTask>.Failure(pbiProblem);

        var modelProblem = RunModels.ProblemOf(request.Model, request.Effort);

        if (modelProblem is not null)
            return Outcome<NewTask>.Failure(Problem.Invalid(modelProblem));

        var checkoutProblem = PcCheckouts.ProblemOf(request.PcCheckout, reposRoot);

        if (checkoutProblem is not null)
        {
            return Outcome<NewTask>.Failure(Problem.Invalid(checkoutProblem));
        }

        return Outcome<NewTask>.Success(new NewTask(request.Vault, (request.Type ?? "").Trim(), request.Title ?? "", request.Description ?? "", pbiId, request.Repos ?? [], RunConfig: request.RunConfig, CreatedBy: CreatedByOf(request), RunModel: RunModels.Of(request.Model, request.Effort), PcCheckout: PcCheckouts.Of(request.PcCheckout), Priority: request.Priority));
    }

    // The task form acts as "human"; any other actor (a chat, an agent) made the task through task_create.
    private static string CreatedByOf(CreateTaskRequest request) => ActorOf(request) == DefaultActor ? ItemData.CreatedByUser : ItemData.CreatedByAgent;

    private static string ActorOf(CreateTaskRequest request) => string.IsNullOrWhiteSpace(request.Actor) ? DefaultActor : request.Actor.Trim();
}
