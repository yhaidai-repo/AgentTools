using PowerLoom.Infrastructure.Backlog.Moving;

namespace PowerLoom.Infrastructure.Backlog;

public static class BacklogSetup
{
    public static WebApplicationBuilder AddPowerLoomBacklog(this WebApplicationBuilder builder)
    {
        builder.Services
            .AddOptions<BacklogOptions>()
            .BindConfiguration(BacklogOptions.Section)
            .Validate(options => !string.IsNullOrWhiteSpace(options.Root), "Backlog:Root is required: PowerLoom's backlog vault mount.")
            .ValidateOnStart();
        builder.Services.AddSingleton<BacklogRootGuard>();
        builder.Services.AddSingleton<BacklogFiles>();
        builder.Services.AddSingleton<BacklogMoveGate>();
        builder.Services.AddScoped<BacklogRootCheck>();
        builder.Services.AddScoped<BacklogLayout>();
        builder.Services.AddScoped<BacklogRelocator>();
        builder.Services.AddScoped<BacklogTreeMover>();
        builder.Services.AddHostedService<BacklogTreeMoveStartup>();

        return builder;
    }
}
