using PowerLoom.Infrastructure.Skills;

namespace PowerLoom.Features.Skills;

public static class SkillsFeature
{
    public static IServiceCollection AddSkillsFeature(this IServiceCollection services)
    {
        services.AddOptions<SkillsOptions>().BindConfiguration(SkillsOptions.Section);
        services.AddScoped<SkillFolders>();
        services.AddScoped<SkillFiles>();
        services.AddScoped<SkillEditing>();
        services.AddScoped<SkillUploading>();
        services.AddScoped<ShippedSkillsRefresher>();
        services.AddHostedService<ShippedSkillsRefresh>();

        return services;
    }
}
