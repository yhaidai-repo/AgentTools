using PowerLoom.Features.Reviews.FixTask;

namespace PowerLoom.Features.Reviews;

public static class ReviewsFeature
{
    public static IServiceCollection AddReviewsFeature(this IServiceCollection services)
    {
        services.AddScoped<ReviewFixPlans>();
        services.AddScoped<ReviewFixRunScope>();
        services.AddScoped<ReviewFixTasks>();

        return services;
    }
}
