using System.Text;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Backlog;

// Rows and files for the tree tests: each test makes a vault of its own, so the rows other tests left in the shared database
// are never part of what a test moves or renders.
public sealed class BacklogSeed(PowerLoomHost host)
{
    // Work item ids are the database's primary keys, shared by every test: each seed takes ten of its own.
    private static int counter = 72000;

    public int Parent { get; } = Interlocked.Add(ref counter, 10);

    public int Child => Parent + 1;

    public int Grandchild => Parent + 2;

    public int Other => Parent + 3;

    public string ParentFolder => $"pbi/PBI-{Parent}-parent";

    public string FlowId => $"FL-{Parent}";

    public string ExecutionId => $"FX-{Parent}";

    public string Vault { get; } = $"tree-{Guid.NewGuid():N}"[..14];

    public string Root => Path.Combine(host.BacklogRoot, Vault);

    public async Task<IServiceScope> OpenAsync()
    {
        var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Vaults.Add(new Vault { Name = Vault, Features = "{}", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        Directory.CreateDirectory(Root);

        return scope;
    }

    public WorkItem Pbi(int adoId, string title, string? vaultPath = null, int? parentId = null) => new()
    {
        AdoId = adoId,
        Vault = Vault,
        Type = "Product Backlog Item",
        Title = title,
        AdoState = "Active",
        Rev = 1,
        ContentHash = "h",
        Skills = "[]",
        ConfluencePages = "[]",
        PipelineStatus = PipelineStatus.Development,
        VaultPath = vaultPath,
        ParentId = parentId,
        SyncedAt = DateTime.UtcNow,
    };

    public LocalItem Item(string id, int? adoId, string kind, string? vaultPath = null, string? data = null, string? flowExecutionId = null) => new()
    {
        Id = id,
        FlowExecutionId = flowExecutionId,
        Vault = Vault,
        PbiId = adoId,
        Kind = kind,
        Status = ItemStatus.Open,
        Title = $"title of {id}",
        Assignee = "agent:research",
        HeldBy = "[]",
        VaultPath = vaultPath,
        Data = data,
        CreatedAt = DateTime.UtcNow,
        UpdatedAt = DateTime.UtcNow,
    };

    public Attachment Upload(int? adoId, string? itemId, string fileName, string? vaultPath = null) => new()
    {
        PbiId = adoId,
        ItemId = itemId,
        FileName = fileName,
        ContentType = "text/csv",
        SizeBytes = 3,
        Content = Encoding.UTF8.GetBytes("1,2"),
        VaultPath = vaultPath,
        CreatedAt = DateTime.UtcNow,
    };

    public RunResult Result(int? adoId, string? taskId, long? runId) => new()
    {
        PbiId = adoId,
        TaskId = taskId,
        RunId = runId,
        Agent = "research",
        Status = "complete",
        Body = "# Found it\n\nDetails.",
        CreatedAt = DateTime.UtcNow,
    };

    public async Task<long> RunAsync(PowerLoomDbContext db, int? adoId, string? itemId)
    {
        var run = new AgentRun { PbiId = adoId, ItemId = itemId, Stage = "research", Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow, EndedAt = DateTime.UtcNow };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    // A definition other tests' migrations can read: they rewrite every flow in the shared database.
    private const string Definition = """{"nodes":[{"id":"plan","type":"agent","agent":"planner","kind":"planning","title":"Plan","position":{"x":0,"y":0}}],"edges":[]}""";

    public async Task AddExecutionAsync(PowerLoomDbContext db)
    {
        db.Flows.Add(new Flow { Id = FlowId, Vault = Vault, Name = FlowId, Version = 1, Definition = Definition, Approval = "ask", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        db.FlowExecutions.Add(new FlowExecution { Id = ExecutionId, FlowId = FlowId, FlowVersion = 1, Definition = Definition, Vault = Vault, TargetKind = "task", Status = "running", StartedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    public void Write(string relative, byte[] bytes)
    {
        var path = Path.Combine(Root, relative);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, bytes);
    }

    public void Write(string relative, string text) => Write(relative, new UTF8Encoding(false).GetBytes(text));

    public bool Exists(string relative) => File.Exists(Path.Combine(Root, relative)) || Directory.Exists(Path.Combine(Root, relative));

    public byte[] Read(string relative) => File.ReadAllBytes(Path.Combine(Root, relative));

    public string ReadText(string relative) => Encoding.UTF8.GetString(Read(relative));

    public string[] Files() => Directory.GetFiles(Root, "*", SearchOption.AllDirectories).Select(file => Path.GetRelativePath(Root, file).Replace('\\', '/')).Order().ToArray();
}
