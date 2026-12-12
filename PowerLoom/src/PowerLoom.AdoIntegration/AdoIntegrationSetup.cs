using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Features.CollectDocuments;
using PowerLoom.AdoIntegration.Features.Connection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Scheduling;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.AdoIntegration;

public static class AdoIntegrationSetup
{
    public const string HttpClientName = "ado";

    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(30);

    public static WebApplicationBuilder AddAdoIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpClient(HttpClientName).ConfigureHttpClient(client => client.Timeout = RequestTimeout);
        builder.Services.AddSingleton<AdoRunLog>();
        builder.Services.AddSingleton<IAdoClientFactory, AdoClientFactory>();
        builder.Services.AddScoped<AdoSettingsStore>();
        builder.Services.AddScoped<ConnectionChecker>();
        builder.Services.AddScoped<WorkItemStore>();
        builder.Services.AddScoped<SyncBookkeeping>();
        builder.Services.AddScoped<SprintSync>();
        builder.Services.AddScoped<ChangedWorkItems>();
        builder.Services.AddScoped<NewPbiTriggers>();
        builder.Services.AddScoped<SinglePbiSync>();
        builder.Services.AddScoped<ImportSync>();
        builder.Services.AddScoped<IMailLinkJob, MailLinkJob>();
        builder.Services.AddScoped<DiscussionSync>();
        builder.Services.AddScoped<PullRequestSync>();
        builder.Services.AddScoped<BranchReviewMove>();
        builder.Services.AddScoped<IPullRequestHeads, PullRequestHeads>();
        builder.Services.AddScoped<IRemoteBranches, Features.RemoteBranches.AdoRemoteBranches>();
        builder.Services.AddScoped<BugReferences>();
        builder.Services.AddScoped<CommentWorkItemLinker>();
        builder.Services.AddScoped<LinkedWorkItemFetcher>();
        builder.Services.AddScoped<Features.AddReview.ReviewAdding>();
        builder.Services.AddScoped<LinkedDocumentCollector>();
        builder.Services.AddSingleton<ICronSource, AdoCronSource>();
        // PBI notes link to the work item's page in Azure DevOps.
        builder.Services.AddScoped<IWorkItemLinks, WorkItemLinks>();

        return builder;
    }
}
