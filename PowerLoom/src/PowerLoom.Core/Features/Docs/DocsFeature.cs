using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Docs.Records;
using PowerLoom.Features.Docs.TestCases;

namespace PowerLoom.Features.Docs;

public static class DocsFeature
{
    public static IServiceCollection AddDocsFeature(this IServiceCollection services)
    {
        services.AddScoped<RecordSources>();
        services.AddScoped<ChatRecords>();
        services.AddScoped<WwwRecords>();
        services.AddScoped<WwwRecordUpdates>();
        services.AddScoped<CodeRuleNoteStore>();
        services.AddScoped<CodeRules.CodeRules>();
        services.AddScoped<CodeRuleEditor>();
        services.AddSingleton<CodeRuleHeaderMigration>();
        services.AddSingleton<ReviewRulesMigration>();
        services.AddHostedService<ReviewRulesMigrator>();
        services.AddScoped<TestCaseNoteStore>();
        services.AddScoped<TestCases.TestCases>();
        services.AddScoped<TestCaseEditor>();
        services.AddScoped<FactSettingsStore>();
        services.AddScoped<FactRecheckDates>();
        services.AddScoped<FactProposals>();
        services.AddScoped<FactProposalAnswers>();
        services.AddScoped<FactProposalDuplicates>();
        services.AddScoped<StaleFactFindings>();
        services.AddScoped<FactRegister>();
        services.AddScoped<FactReviewDecisions>();
        services.AddScoped<IRecordWriter, WwwRecordWriter>();
        services.AddScoped<IRecordWriter, FindingRecordWriter>();

        return services;
    }
}
