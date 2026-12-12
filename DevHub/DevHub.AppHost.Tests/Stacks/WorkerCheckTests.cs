using System.Text.Json;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;

namespace DevHub.AppHost.Tests.Stacks;

// A background host's worker check: the start waits for its verdict, a failed one stops the stack, and the status shows
// the workers asked for apart from the ones the check saw.
public sealed class WorkerCheckTests : IDisposable
{
    private const string CheckedManifest = """
        {
          "project": "shop",
          "defaultEnvironment": "dev",
          "hooks": {
            "worker-check": { "command": "pwsh", "args": ["-NoProfile", "-File", "{toolDir}/hooks/Assert-WorkerConfig.ps1", "-Resource", "{resource}"], "reads": [] }
          },
          "resources": {
            "worker": { "type": "dotnet", "repo": "shop", "path": "worker/Worker.csproj", "configurable": ["workers"], "hooks": { "afterStart": ["worker-check"] } }
          }
        }
        """;

    private readonly StackHarness _harness = new();

    private StartStackRequest WorkerRequest() =>
        new(["worker"], null, null, StackHarness.Owner, null, new Dictionary<string, JsonElement> { ["worker"] = JsonDocument.Parse("""{"workers":{"ProcessFileHistoryWorker":{}}}""").RootElement });

    private void WriteCheckedManifest() => File.WriteAllText(Path.Combine(_harness.Options.ProjectDir, "manifest.json"), CheckedManifest);

    private void RecordOnStart(string record) =>
        _harness.Cli.OnResourceStarted = _ => File.WriteAllText(Path.Combine(_harness.Shop.Project.StackDir, "worker-check-worker.json"), record);

    [Fact]
    public async Task A_failed_check_fails_the_start_and_stops_the_stack()
    {
        WriteCheckedManifest();
        RecordOnStart("""{"status":"failed","reason":"The host runs a worker that was not asked for: PatientSyncJob.","workersSeen":["PatientSyncJob"]}""");

        var status = await _harness.StartAsync(WorkerRequest());

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Equal(1, status.ExitCode);
        Assert.False(status.Running);
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
        Assert.Contains("The worker check of worker failed, so it and the stack were stopped: The host runs a worker that was not asked for: PatientSyncJob.", status.Output);
        Assert.Null(_harness.Shop.Desired.Load());
    }

    [Fact]
    public async Task A_verified_check_lets_the_start_finish_and_the_status_shows_asked_for_and_seen_workers()
    {
        WriteCheckedManifest();
        RecordOnStart("""{"status":"verified","reason":null,"workersSeen":["ProcessFileHistoryWorker"]}""");

        var status = await _harness.StartAsync(WorkerRequest());

        var worker = status.Services.Single();

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal(["ProcessFileHistoryWorker"], worker.Workers!);
        Assert.Equal(["ProcessFileHistoryWorker"], worker.WorkersSeen!);
        Assert.Equal("verified", worker.WorkerCheck);
    }

    [Fact]
    public async Task A_check_that_never_reports_fails_the_start()
    {
        WriteCheckedManifest();
        RecordOnStart("""{"status":"starting","reason":null,"workersSeen":[]}""");

        var status = await _harness.StartAsync(WorkerRequest());

        Assert.Equal(StackPhase.Failed, status.Phase);
        Assert.Contains(status.Output, line => line.Contains("The worker check of worker did not report (starting)"));
        Assert.Equal(0, _harness.Cli.RunningAppHosts);
    }

    [Fact]
    public async Task A_host_whose_manifest_has_no_check_starts_and_the_status_says_it_was_not_checked()
    {
        var status = await _harness.StartAsync(WorkerRequest());

        var worker = status.Services.Single();

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Null(worker.WorkersSeen);
        Assert.StartsWith("not checked", worker.WorkerCheck);
    }

    [Fact]
    public async Task The_record_of_a_run_before_is_not_read_as_this_ones()
    {
        WriteCheckedManifest();
        Directory.CreateDirectory(_harness.Shop.Project.StackDir);
        File.WriteAllText(Path.Combine(_harness.Shop.Project.StackDir, "worker-check-worker.json"), """{"status":"failed","reason":"old run","workersSeen":[]}""");
        _harness.Cli.OnResourceStarted = _ => File.WriteAllText(Path.Combine(_harness.Shop.Project.StackDir, "worker-check-worker.json"), """{"status":"ok","reason":null,"workersSeen":[]}""");

        var status = await _harness.StartAsync(WorkerRequest());

        Assert.Equal(StackPhase.Ready, status.Phase);
        Assert.Equal("ok", status.Services.Single().WorkerCheck);
    }

    public void Dispose() => _harness.Dispose();
}
