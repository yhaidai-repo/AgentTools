namespace PowerLoom.Infrastructure.ServiceToken;

public static class ServiceTokenSetup
{
    public static WebApplicationBuilder AddPowerLoomServiceToken(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<ServiceTokenOptions>().BindConfiguration(ServiceTokenOptions.Section).ValidateOnStart();

        return builder;
    }

    public static WebApplication UsePowerLoomServiceToken(this WebApplication app)
    {
        app.UseMiddleware<ServiceTokenMiddleware>();

        return app;
    }
}
