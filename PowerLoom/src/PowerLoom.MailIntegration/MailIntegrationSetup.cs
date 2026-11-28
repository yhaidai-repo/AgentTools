using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Imap;
using PowerLoom.MailIntegration.Features.Connection;
using PowerLoom.MailIntegration.Features.Inbox;
using PowerLoom.MailIntegration.Features.Inbox.Review;
using PowerLoom.MailIntegration.Features.LinkJobs;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;
using Wolverine;

namespace PowerLoom.MailIntegration;

public static class MailIntegrationSetup
{
    public const string HttpClientName = "mail";
    public const string QueueName = "mail";

    public static WebApplicationBuilder AddMailIntegration(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<MailOptions>().BindConfiguration(MailOptions.Section);
        builder.Services.AddHttpClient(HttpClientName).ConfigureHttpClient((provider, client) => client.MaxResponseContentBufferSize = provider.GetRequiredService<IOptions<MailOptions>>().Value.MaxMessageBytes * 2);
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<MailTokenCache>();
        builder.Services.AddSingleton<IImapSessions, MailKitImapSessions>();
        builder.Services.AddScoped<OAuthTokens>();
        builder.Services.AddScoped<MailTokenSource>();
        builder.Services.AddScoped<IMailboxReaders, MailboxReaders>();
        builder.Services.AddScoped<MailSettingsStore>();
        builder.Services.AddScoped<MailStateStore>();
        builder.Services.AddScoped<MailConnection>();
        builder.Services.AddScoped<LinkJobSettings>();
        builder.Services.AddScoped<MailSignIn>();
        builder.Services.AddScoped<MailLedger>();
        builder.Services.AddScoped<MailTriggerFlows>();
        builder.Services.AddOptions<ReportAddressOptions>().BindConfiguration(ReportAddressOptions.Section);
        builder.Services.AddScoped<TrustedAddresses>();
        builder.Services.AddScoped<MailSenders>();
        builder.Services.AddSingleton<IMailSender, MailKitMailSender>();
        builder.Services.AddScoped<TrustedSends>();
        builder.Services.AddScoped<TestMails>();
        builder.Services.AddScoped<ProblemReportRoutes>();
        builder.Services.AddScoped<ProblemReportBuilds>();
        builder.Services.AddScoped<ProblemReportDrafts>();
        builder.Services.AddScoped<ProblemReportSending>();
        builder.Services.AddScoped<IArtefactCleaner, SentProblemReportDraftsCleaner>();
        builder.Services.AddScoped<ReceivedReportRecords>();
        builder.Services.AddOptions<ReportReceivingOptions>().BindConfiguration(ReportReceivingOptions.Section);
        builder.Services.AddScoped<ReportSenderCap>();
        builder.Services.AddScoped<ReportMailCheck>();
        builder.Services.AddScoped<IMailTaskIntake, ProblemReportIntake>();
        builder.Services.AddScoped<IRunOutputHandler, ReportProposalOutputHandler>();
        builder.Services.AddScoped<ReceivedReportQueries>();
        builder.Services.AddScoped<ProblemReportRecordSettings>();
        builder.Services.AddScoped<ReportRecordWriting>();
        builder.Services.AddScoped<ReportReplies>();
        builder.Services.AddScoped<ReportReplyDelivery>();
        builder.Services.AddScoped<ReportDeskTasks>();
        builder.Services.AddScoped<StuckApprovalRecovery>();
        builder.Services.AddSingleton<ICronSource, StuckApprovalCronSource>();
        builder.Services.AddScoped<IArtefactCleaner, ReceivedProblemReportsCleaner>();
        builder.Services.AddScoped<IStorageArea, ReceivedProblemReportsCleaner>();
        builder.Services.AddScoped<ReportApproval>();
        builder.Services.AddScoped<ReportDismissal>();
        builder.Services.AddScoped<MailHandling>();
        builder.Services.AddScoped<MailboxSync>();
        builder.Services.AddScoped<MailSync>();
        builder.Services.AddSingleton<MailRunLog>();
        builder.Services.AddSingleton<ICronSource, MailCronSource>();

        // Its own sequential queue, outside the shared vault slots: a slow mailbox holds up only other mail syncs, and no two overlap.
        builder.Services.ConfigureWolverine(options => options.PublishMessage<SyncMail>().ToLocalQueue(QueueName).Sequential());

        return builder;
    }
}
