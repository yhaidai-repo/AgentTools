var app = WebApplication.CreateBuilder(args).Build();

var instance = Environment.GetEnvironmentVariable("CATALOG_INSTANCE") ?? "unnamed";

app.MapGet("/health", () => "ok");
app.MapGet("/items", () => new { instance, items = new[] { "apple", "pear" } });

app.Run();
