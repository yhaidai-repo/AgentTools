using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.Records;

namespace PowerLoom.Features.Docs;

public static class DocsFeature
{
    public static IServiceCollection AddDocsFeature(this IServiceCollection services)
    {
        services.AddScoped<RecordSources>();
        services.AddScoped<ChatRecords>();
        services.AddScoped<CodeRules.CodeRules>();
        services.AddSingleton<ReviewRulesMigration>();
        services.AddHostedService<ReviewRulesMigrator>();
        services.AddScoped<IRecordWriter, WwwRecordWriter>();
        services.AddScoped<IRecordWriter, FindingRecordWriter>();

        return services;
    }
}
