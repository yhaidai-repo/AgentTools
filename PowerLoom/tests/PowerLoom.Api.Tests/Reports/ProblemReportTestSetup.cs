using System.Net.Http.Headers;
using System.Net.Http.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.Api.Tests.Mail;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Reports;

// What the report tests share: the report address, the default mail account, posting a draft and the stored rows.
internal sealed class ProblemReportTestSetup(PowerLoomHost host)
{
    public const string ReportAddress = "reports@author.example";
    public const string AccountAddress = "me@example.com";
    public const string DraftsPath = "/api/problem-reports/drafts";

    public FakeMailSender Servers => host.Host.Services.GetRequiredService<FakeMailSender>();

    public static string SendPath(Guid id) => $"/api/problem-reports/{id}/send";

    // The test host has no PROBLEM_REPORT_ADDRESS: set on the options the app reads, and cleared again by ResetAsync.
    public void UseReportAddress(string address) => host.Host.Services.GetRequiredService<IOptions<ReportAddressOptions>>().Value.Address = address;

    // An IMAP mailbox with an SMTP host, saved through the mailbox endpoint: the only mailbox that can send, so the default one.
    public async Task ConnectAccountAsync()
    {
        var request = new SaveMailboxRequest(null, "Reports mailbox", MailboxKinds.Imap, true, null, "imap.example.com", 993, true, AccountAddress, "app-password", SmtpHost: "smtp.example.com", SmtpPort: 465, SmtpSecurity: SmtpSecurities.Tls);

        await host.Host.PutJson(request, $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes").Receive<MailboxSummary>();
    }

    public async Task<HttpResponseMessage> PostDraftAsync(string? report, params (string Name, string Type, byte[] Content)[] files)
    {
        using var client = host.Host.Server.CreateClient();
        using var content = new MultipartFormDataContent();

        if (report is not null)
            content.Add(new StringContent(report), "report");

        foreach (var file in files)
            content.Add(FileContent(file.Type, file.Content), "files", file.Name);

        return await client.PostAsync(DraftsPath, content);
    }

    public async Task<ProblemReportDraftSummary> DraftAsync(params (string Name, string Type, byte[] Content)[] files)
    {
        using var response = await PostDraftAsync(SampleReport.Text(), files);

        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());

        return (await response.Content.ReadFromJsonAsync<ProblemReportDraftSummary>())!;
    }

    public async Task<HttpResponseMessage> SendAsync(Guid id)
    {
        using var client = host.Host.Server.CreateClient();

        return await client.PostAsync(SendPath(id), null);
    }

    // The build a report names is the latest migration the database has, whichever feature added it last.
    public async Task<string> LatestMigrationAsync()
    {
        var applied = await WithDbAsync(async db => (await db.Database.GetAppliedMigrationsAsync()).ToList());

        return applied[^1];
    }

    public Task<List<SentProblemReport>> StoredAsync()
    {
        return WithDbAsync(db => db.Set<SentProblemReport>().AsNoTracking().Include(report => report.Files).OrderBy(report => report.Id).ToListAsync());
    }

    public Task AgeAsync(Guid id, TimeSpan age)
    {
        var createdAt = DateTime.UtcNow - age;

        return WithDbAsync(db => db.Set<SentProblemReport>().Where(report => report.Id == id).ExecuteUpdateAsync(set => set.SetProperty(report => report.CreatedAt, createdAt)));
    }

    public async Task ResetAsync()
    {
        UseReportAddress("");
        Servers.Reset();
        await WithDbAsync(db => db.Set<SentProblemReport>().ExecuteDeleteAsync());
        await ResetMailboxesAsync();
    }

    public async Task ResetMailboxesAsync()
    {
        await WithServicesAsync(services => services.GetRequiredService<MailSettingsStore>().SaveAsync(PowerLoomHost.Vault, new MailSettings(), CancellationToken.None));
        await WithServicesAsync(services => GlobalSettings.DeleteAsync(services.GetRequiredService<PowerLoomDbContext>(), MailDefaultSetting.Key, CancellationToken.None));
    }

    public async Task<T> WithDbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private async Task WithServicesAsync(Func<IServiceProvider, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider);
    }

    private static ByteArrayContent FileContent(string type, byte[] bytes)
    {
        var content = new ByteArrayContent(bytes);

        content.Headers.ContentType = MediaTypeHeaderValue.Parse(type);

        return content;
    }
}
