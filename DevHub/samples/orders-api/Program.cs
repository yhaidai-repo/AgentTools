var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpClient();

var app = builder.Build();

var catalogBaseUrl = app.Configuration["Catalog:BaseUrl"];
var catalogApiKey = app.Configuration["Catalog:ApiKey"] ?? "";

app.MapGet("/health", () => "ok");

app.MapGet("/orders", async (IHttpClientFactory clients) =>
{
    var catalog = await clients.CreateClient().GetStringAsync($"{catalogBaseUrl}/items");

    return Results.Text(catalog, "application/json");
});

// Shows that the key arrived (its length only).
app.MapGet("/config", () => new
{
    catalogBaseUrl,
    keyLength = catalogApiKey.Length,
});

app.Run();
