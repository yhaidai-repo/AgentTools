using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using Wolverine;
using Wolverine.Tracking;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

// Single write API, stage 1a: what a run commits reaches the database through POST /api/runs/{id}/outputs, once per step.
[Collection(PowerLoomCollection.Name)]
public sealed class RunOutputsTests(PowerLoomHost host)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_retried_step_with_the_same_key_writes_nothing_twice_even_when_its_content_differs()
    {
        var runId = await SeedRunAsync(770001);
        var first = ResultStep(runId, 770001, "result", "complete", "Done.");
        var retry = ResultStep(runId, 770001, "result", "complete", "Done, said differently.");

        var committed = await PostAsync(runId, first);
        var replayed = await PostAsync(runId, retry);
        var replayedAgain = await PostAsync(runId, first);

        Assert.False(committed.Replayed);
        Assert.True(replayed.Replayed);
        Assert.True(replayedAgain.Replayed);
        Assert.Equal(["result: complete"], replayed.Lines);
        Assert.Equal(["Done."], await ResultBodiesAsync(runId));
        Assert.Equal(["result: complete"], await RunLinesAsync(runId));
    }

    [Fact]
    public async Task The_journal_keeps_a_hash_of_what_a_step_carried_and_a_changed_retry_still_gets_the_stored_answer()
    {
        var runId = await SeedRunAsync(770020);

        await PostAsync(runId, ResultStep(runId, 770020, "result", "complete", "Done."));

        var hash = await DbAsync(db => db.Database.SqlQuery<string>($"select result->>'contentHash' as \"Value\" from agent_commit_step where step_key = 'result' and root_run_id = {runId}").SingleAsync());
        var retry = await PostAsync(runId, ResultStep(runId, 770020, "result", "complete", "Done, later."));

        Assert.False(string.IsNullOrEmpty(hash));
        Assert.True(retry.Replayed);
        Assert.Equal(["Done."], await ResultBodiesAsync(runId));
    }

    [Fact]
    public async Task An_unknown_run_is_not_found_and_a_payload_without_what_it_needs_is_refused()
    {
        var runId = await SeedRunAsync(770021);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(ResultStep(runId + 100000, 770021, "result", "complete", "x")).ToUrl($"/api/runs/{runId + 100000}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
        await RefuseAsync(runId, Step(runId, "plan", Output("plan", new { content = new { }, inspect = new { }, schemaVersion = 1 })));
        await RefuseAsync(runId, Step(runId, "result", Output("result", new { taskId = "RT-770021-001", agent = "a", status = "complete" })));
    }

    [Fact]
    public async Task Concurrent_test_case_saves_and_repeated_cases_in_one_request_leave_one_row_per_case()
    {
        const int adoId = 770022;

        await SeedRunAsync(adoId);

        RunOutput Save(string title) => Output("test-cases", new { pbiId = adoId, cases = new[] { new { adoId = 1, title, state = "Ready", priority = (int?)null, rev = 1, stepsMd = "s" }, new { adoId = 1, title = title + " again", state = "Ready", priority = (int?)null, rev = 1, stepsMd = "s" } } });

        await Task.WhenAll(Enumerable.Range(0, 6).Select(index => PostAsync(0, new RunOutputsRequest(null, null, [Save($"T{index}")]))));

        Assert.Equal(1, await CountAsync($"select count(*) from test_case where pbi_id = {adoId}"));
    }

    [Fact]
    public async Task A_new_step_key_commits_again_and_a_second_result_for_one_run_is_answered_with_the_first_not_refused()
    {
        const int adoId = 770002;
        var runId = await SeedRunAsync(adoId);

        await PostAsync(runId, Step(runId, "estimate", Output("estimate", new { pbiId = adoId, taskId = $"RT-{adoId}-001", agent = "planning", humanHours = 1, agentHours = (int?)null, complexity = (int?)null, confidence = (string?)null, basis = "b" })));
        await PostAsync(runId, ResultStep(runId, adoId, "result", "complete", "One."));

        var again = await PostAsync(runId, ResultStep(runId, adoId, "checkpoint", "partial", "Two."));

        Assert.Equal(["result: complete"], again.Lines);
        Assert.Equal(["One."], await ResultBodiesAsync(runId));
        Assert.Equal(1, await CountAsync($"select count(*) from pbi_estimate where pbi_id = {adoId}"));
    }

    [Fact]
    public async Task Each_output_kind_lands_as_the_runner_wrote_it_before()
    {
        const int adoId = 770003;
        var runId = await SeedRunAsync(adoId);
        var plan = Output("plan", new { owner = new { pbiId = adoId }, content = new { goal = "g" }, inspect = new { phases = 1 }, schemaVersion = 1, contentHash = "h1" });
        var estimate = Output("estimate", new { pbiId = adoId, taskId = "RT-770003-001", agent = "planning", humanHours = 6, agentHours = 2, complexity = 3, confidence = "high", basis = "small" });

        var answer = await PostAsync(runId, Step(runId, "writer", plan, plan, estimate));
        var build = await PostAsync(runId, Step(runId, "build", Output("build", new { owner = new { pbiId = adoId }, content = new { planVersion = 2 }, inspect = new { }, schemaVersion = 1, planVersion = 2 })));

        Assert.Equal(["plan v1", "plan v2", $"PBI-{adoId} estimate"], answer.Lines);
        Assert.Equal(["build v1"], build.Lines);
        Assert.Equal(["plan v1", "plan v2", $"PBI-{adoId} estimate", "build v1"], await RunLinesAsync(runId));
        Assert.Equal(2, await CountAsync($"select count(*) from planning_snapshot where pbi_id = {adoId}"));
        Assert.Equal(2, await CountAsync($"select plan_version from implementation_snapshot where pbi_id = {adoId}"));
        Assert.Equal(6m, (await DbAsync(db => db.PbiEstimates.SingleAsync(row => row.PbiId == adoId))).HumanHours);
    }

    [Fact]
    public async Task An_estimate_keeps_its_stages_and_one_without_them_stores_none()
    {
        const int adoId = 770090;
        var runId = await SeedRunAsync(adoId);
        var stages = new[] { new { stage = "implement", agentHours = 2.5, userHours = 0.5 } };
        var staged = Output("estimate", new { pbiId = adoId, taskId = $"RT-{adoId}-001", agent = "planning", humanHours = 6, agentHours = 2.5, userHours = 0.5, stages, complexity = 3, confidence = "high", basis = "staged" });
        var plain = Output("estimate", new { pbiId = adoId, taskId = $"RT-{adoId}-001", agent = "planning", humanHours = 6, agentHours = 2, complexity = 3, confidence = "high", basis = "plain" });

        await PostAsync(runId, Step(runId, "estimates", staged, plain));

        var rows = await DbAsync(db => db.PbiEstimates.Where(row => row.PbiId == adoId).ToListAsync());
        var withStages = rows.Single(row => row.Basis == "staged");
        var without = rows.Single(row => row.Basis == "plain");

        Assert.Equal(0.5m, withStages.UserHours);
        Assert.Equal([new EstimateStage("implement", 2.5m, 0.5m)], NoteJson.List<EstimateStage>(withStages.Stages));
        Assert.Null(without.UserHours);
        Assert.Null(without.Stages);
    }

    [Fact]
    public async Task A_refused_output_comes_back_as_a_result_and_takes_the_whole_step_back()
    {
        var runId = await SeedRunAsync(770004);
        var body = new RunOutputsRequest(runId, "refused", [Output("result", new { taskId = "RT-770004-001", pbiId = 770004, agent = "planning", status = "complete", body = "Written first." }), Output("hand-over-note", new { taskId = "NOPE-1", block = "x" })]);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        Assert.Empty(await ResultBodiesAsync(runId));
        Assert.Equal(0, await CountAsync($"select count(*) from agent_commit_step where root_run_id = {runId}"));
    }

    [Fact]
    public async Task An_unknown_kind_a_missing_step_key_and_a_missing_run_are_refused()
    {
        var runId = await SeedRunAsync(770005);

        await RefuseAsync(runId, new RunOutputsRequest(runId, "k", [Output("nonsense", new { })]));
        await RefuseAsync(runId, new RunOutputsRequest(null, null, [Output("result", new { taskId = "RT-770005-001", agent = "a", status = "complete", body = "b" })]));
        await RefuseAsync(0, new RunOutputsRequest(0, "k", [Output("result", new { taskId = "RT-770005-001", agent = "a", status = "complete", body = "b" })]));
    }

    [Fact]
    public async Task Review_comments_are_numbered_per_pull_request_and_the_summary_keeps_one_version_per_run()
    {
        const int prId = 770006;
        var runId = await SeedRunAsync(770007);

        await SeedReviewAsync(prId, ReviewStatus.Active);

        var comments = await PostAsync(runId, Step(runId, "review-comments", Output("review-comments", new
        {
            prId, commit = "c2", outdatedIds = new[] { "RC-770006-001" }, updates = Array.Empty<object>(),
            comments = new[] { new { path = "a.cs", startLine = 1, endLine = 2, severity = "major", category = "correctness", body = "Why?", snippet = "x", snippetStartLine = 1 } },
        })));
        var summary = Output("review-summary", new { prId, reviewedCommit = "c2", reviewedIteration = 1, ready = new { summaryMd = "Fine.", details = new { version = 1 } }, gated = (object?)null, seenCommentKeys = new[] { "k1" } });

        await PostAsync(runId, Step(runId, "review-summary", summary));
        await PostAsync(runId, Step(runId, "review-summary-again", summary));

        Assert.Equal(["RC-770006-002", "RC-770006-001 outdated"], comments.Lines);
        Assert.Equal("RC-770006-002", comments.Results[0].GetProperty("addedIds")[0].GetString());
        Assert.Equal(1, comments.Results[0].GetProperty("unresolved").GetInt32());
        Assert.Equal(ReviewCommentStatus.Outdated, (await DbAsync(db => db.ReviewComments.SingleAsync(row => row.Id == "RC-770006-001"))).Status);
        Assert.Equal(1, await CountAsync($"select count(*) from code_review_version where run_id = {runId}"));
        Assert.Equal("Fine.", (await DbAsync(db => db.CodeReviews.SingleAsync(row => row.PrId == prId))).SummaryMd);
    }

    [Fact]
    public async Task A_review_step_stores_the_gated_summary_while_blocking_comments_are_unresolved_and_the_ready_one_after()
    {
        const int prId = 770012;
        var runId = await SeedRunAsync(770013);

        await SeedReviewAsync(prId, ReviewStatus.Active);

        var comments = Output("review-comments", new { prId, commit = "c2", outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = new[] { new { path = "a.cs", startLine = 1, endLine = 1, severity = "major", body = "n", snippet = "x", snippetStartLine = 1 } } });
        var summary = GatedSummary(prId);

        await PostAsync(runId, Step(runId, "review", comments, summary));

        var gated = await DbAsync(db => db.CodeReviews.AsNoTracking().SingleAsync(row => row.PrId == prId));

        Assert.Equal("Blocked by 1, see RC-770012-002.", gated.SummaryMd);
        Assert.Contains("\"coveredBy\":\"RC-770012-002\"", gated.Details!.Replace(" ", ""));
        Assert.Contains("1 left", gated.Details);

        await DbAsync(async db =>
        {
            foreach (var comment in db.ReviewComments.Where(row => row.PrId == prId))
                comment.Status = ReviewCommentStatus.Fixed;

            await db.SaveChangesAsync();

            return 0;
        });

        var next = await SeedRunAsync(770014);

        await PostAsync(next, Step(next, "review", Output("review-comments", new { prId, commit = "c3", outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = Array.Empty<object>() }), summary));

        Assert.Equal("Ready.", (await DbAsync(db => db.CodeReviews.AsNoTracking().SingleAsync(row => row.PrId == prId))).SummaryMd);
    }

    [Fact]
    public async Task A_review_step_stores_the_ready_summary_while_only_minor_and_nit_comments_are_unresolved()
    {
        const int prId = 770023;
        var runId = await SeedRunAsync(770024);

        await SeedReviewAsync(prId, ReviewStatus.Active);

        var comments = Output("review-comments", new { prId, commit = "c2", outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = new[] { new { path = "a.cs", startLine = 1, endLine = 1, severity = "nit", body = "n", snippet = "x", snippetStartLine = 1 } } });

        var applied = await PostAsync(runId, Step(runId, "review", comments, GatedSummary(prId)));

        var review = await DbAsync(db => db.CodeReviews.AsNoTracking().SingleAsync(row => row.PrId == prId));

        Assert.Equal("Ready.", review.SummaryMd);
        Assert.Equal(ReviewStatus.Active, review.Status);
        Assert.Equal(2, applied.Results[1].GetProperty("unresolved").GetInt32());
        Assert.False(applied.Results[1].GetProperty("gated").GetBoolean());
    }

    [Fact]
    public async Task Concurrent_review_steps_are_serialized_and_number_their_comments_without_a_clash()
    {
        const int prId = 770015;
        var first = await SeedRunAsync(770016);
        var second = await SeedRunAsync(770017);

        await SeedReviewAsync(prId, ReviewStatus.Active);

        RunOutputsRequest Review(long run) => Step(run, "review", Output("review-comments", new { prId, commit = "c2", outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = new[] { new { path = "a.cs", startLine = 1, endLine = 1, severity = "nit", body = "n", snippet = "x", snippetStartLine = 1 } } }));

        await Task.WhenAll(PostAsync(first, Review(first)), PostAsync(second, Review(second)));

        var ids = await DbAsync(db => db.ReviewComments.Where(row => row.PrId == prId).OrderBy(row => row.Id).Select(row => row.Id).ToListAsync());

        Assert.Equal(["RC-770015-001", "RC-770015-002", "RC-770015-003"], ids);
    }

    [Fact]
    public async Task An_agents_notes_on_a_linked_page_are_stored_through_the_upload_endpoint_with_the_agent_origin()
    {
        const int adoId = 770018;

        await SeedRunAsync(adoId);

        using var client = host.Host.Server.CreateClient();
        using var content = new MultipartFormDataContent { { new StringContent("https://example.test/page"), "sourceUrl" }, { new StringContent("agent"), "origin" }, { new ByteArrayContent("notes"u8.ToArray()), "files", "notes-page.md" } };

        // The upload tells the PBI note to refresh; wait for that message so it never reaches the next test's tracking.
        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ =>
        {
            using var response = await client.PostAsync($"/api/pbis/{adoId}/attachments", content);

            response.EnsureSuccessStatusCode();
        }));

        var stored = await DbAsync(db => db.Attachments.AsNoTracking().SingleAsync(row => row.PbiId == adoId));

        Assert.Equal(AttachmentOrigin.Agent, stored.Origin);
        Assert.Equal("https://example.test/page", stored.SourceUrl);
    }

    [Fact]
    public async Task A_closed_review_refuses_its_records_and_nothing_is_written()
    {
        const int prId = 770008;
        var runId = await SeedRunAsync(770009);

        await SeedReviewAsync(prId, ReviewStatus.Closed);
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "closed", Output("review-comments", new { prId, commit = "c2", outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = new[] { new { path = "a.cs", startLine = 1, endLine = 1, severity = "nit", body = "n", snippet = "x", snippetStartLine = 1 } } }))).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });

        Assert.Equal(1, await CountAsync($"select count(*) from review_comment where pr_id = {prId}"));
    }

    [Fact]
    public async Task The_pbi_level_outputs_need_no_run_and_replace_what_they_write()
    {
        const int adoId = 770010;

        await SeedRunAsync(adoId);
        await PostAsync(0, new RunOutputsRequest(null, null, [Output("work-branch", new { adoId })]));

        var second = await PostAsync(0, new RunOutputsRequest(null, null, [Output("work-branch", new { adoId })]));

        await PostAsync(0, new RunOutputsRequest(null, null, [Output("pbi-skills", new { adoId, skills = new[] { new { name = "s1", reason = "r" } } }), Output("pbi-pages", new { adoId, pages = new[] { new { url = "https://x/wiki/spaces/A/pages/1/One", title = "One", why = "w", by = "refinement" } } })]));
        await PostAsync(0, new RunOutputsRequest(null, null, [Output("pbi-pages", new { adoId, pages = new[] { new { url = "https://x/wiki/spaces/A/pages/1/One", title = "Again", why = "w2", by = "research" }, new { url = "https://x/wiki/spaces/A/pages/2/Two", title = "Two", why = "w", by = "research" } } })]));
        await PostAsync(0, new RunOutputsRequest(null, null, [Output("test-cases", new { pbiId = adoId, cases = new[] { new { adoId = 1, title = "A", state = "Design", priority = (int?)1, rev = 1, stepsMd = "s" }, new { adoId = 2, title = "B", state = "Design", priority = (int?)null, rev = 1, stepsMd = "s" } } })]));
        await PostAsync(0, new RunOutputsRequest(null, null, [Output("test-cases", new { pbiId = adoId, cases = new[] { new { adoId = 2, title = "B2", state = "Ready", priority = (int?)null, rev = 2, stepsMd = "s2" } } })]));

        var pbi = await DbAsync(db => db.WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId));
        var cases = await DbAsync(db => db.TestCases.Where(row => row.PbiId == adoId).ToListAsync());

        Assert.Equal("feature/770010-login-page", second.Results[0].GetProperty("branch").GetString());
        Assert.Equal("feature/770010-login-page", pbi.WorkBranch);
        Assert.Contains("\"s1\"", pbi.Skills);
        Assert.Equal(["One", "Two"], JsonDocument.Parse(pbi.ConfluencePages).RootElement.EnumerateArray().Select(page => page.GetProperty("title").GetString()).ToList());
        Assert.Equal("B2", Assert.Single(cases).Title);
    }

    [Fact]
    public async Task The_runners_skills_never_replace_a_list_the_user_saved()
    {
        const int adoId = 770011;

        await SeedRunAsync(adoId);
        await DbAsync(async db =>
        {
            var pbi = await db.WorkItems.SingleAsync(row => row.AdoId == adoId);
            (pbi.Skills, pbi.SkillsEditedAt) = ("[{\"name\":\"mine\"}]", DateTime.UtcNow);
            await db.SaveChangesAsync();
            return 0;
        });

        var answer = await PostAsync(0, new RunOutputsRequest(null, null, [Output("pbi-skills", new { adoId, skills = new[] { new { name = "agent", reason = "r" } } })]));

        Assert.False(answer.Results[0].GetProperty("saved").GetBoolean());
        Assert.Contains("mine", (await DbAsync(db => db.WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId))).Skills);
    }

    private static RunOutput Output(string kind, object payload) => new(kind, JsonSerializer.SerializeToElement(payload, Json));

    private static RunOutputsRequest Step(long rootRunId, string stepKey, params RunOutput[] outputs) => new(rootRunId, stepKey, [.. outputs]);

    private static RunOutputsRequest ResultStep(long runId, int adoId, string stepKey, string status, string body) => Step(runId, stepKey, Output("result", new { taskId = $"RT-{adoId}-001", pbiId = (int?)adoId, agent = "planning", status, body }));

    private async Task<RunOutputsResult> PostAsync(long runId, RunOutputsRequest request)
    {
        var response = await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));

        return response.ReadAsJson<RunOutputsResult>()!;
    }

    private Task RefuseAsync(long runId, RunOutputsRequest request)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
    }

    private async Task<long> SeedRunAsync(int adoId)
    {
        return await DbAsync(async db =>
        {
            db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "The login page", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

            db.LocalItems.Add(new LocalItem { Id = $"RT-{adoId}-001", Kind = ItemKinds.Refinement, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Refine", Status = ItemStatus.InProgress, Assignee = "agent:planning", HeldBy = "[]" });

            var run = new AgentRun { PbiId = adoId, Stage = "planning", Outcome = RunOutcome.Running };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });
    }

    private static RunOutput GatedSummary(int prId)
    {
        return Output("review-summary", new
        {
            prId, reviewedCommit = "c2", reviewedIteration = 1,
            ready = new { summaryMd = "Ready.", details = new { verdict = "ready", coveredBy = "new:1" } },
            gated = new { summaryMd = "Blocked by {blocking}, see new:1.", details = new { verdict = "not_ready", coveredBy = "new:1", assessment = "{blocking} left" } },
            seenCommentKeys = (string[]?)null,
        });
    }

    private Task SeedReviewAsync(int prId, ReviewStatus status)
    {
        return DbAsync(async db =>
        {
            db.PullRequests.Add(new PullRequest { Id = prId, Vault = PowerLoomHost.Vault, RepoId = "r", RepoName = "POS", Title = "Review me", SourceRef = "refs/heads/f", TargetRef = "refs/heads/main", SourceCommit = "c1", WorkItemIds = "[]", Url = "https://x", IsListed = true, Iteration = 1 });
            db.CodeReviews.Add(new CodeReview { PrId = prId, Status = status });
            db.ReviewComments.Add(new ReviewComment { Id = $"RC-{prId}-001", PrId = prId, Commit = "c1", FilePath = "a.cs", StartLine = 1, EndLine = 2, BodyMd = "Old.", CodeSnippet = "x", SnippetStartLine = 1, Severity = ReviewSeverity.Minor, Status = ReviewCommentStatus.Open });
            await db.SaveChangesAsync();

            return 0;
        });
    }

    private async Task<List<string>> ResultBodiesAsync(long runId) => await DbAsync(db => db.RunResults.Where(row => row.RunId == runId).OrderBy(row => row.Id).Select(row => row.Body).ToListAsync());

    private async Task<List<string>> RunLinesAsync(long runId)
    {
        var outputs = await DbAsync(db => db.AgentRuns.AsNoTracking().Where(row => row.Id == runId).Select(row => row.Outputs).SingleAsync());

        return JsonSerializer.Deserialize<List<string>>(outputs ?? "[]")!;
    }

#pragma warning disable EF1002 // test queries built from constants
    private async Task<int> CountAsync(string sql) => await DbAsync(db => db.Database.SqlQueryRaw<int>($"select ({sql})::int as \"Value\"").SingleAsync());
#pragma warning restore EF1002

    private async Task<T> DbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
