using System.Text.Json;
using System.Text.Json.Serialization;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Secrets;
using DevSecrets.DevHub.Sources;

// The UI's files are copied next to the binary; dotnet run's working directory is wherever the script was started.
var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });

builder.Services.AddOptions<DevHubOptions>()
    .BindConfiguration(DevHubOptions.Section)
    .Validate(o => o.Token.Length >= 32, "DevHub:Token must have at least 32 characters (start DevHub with Start-DevHub.ps1).")
    .Validate(o => File.Exists(Path.Combine(o.ScriptsDir, "Start-LocalStack.ps1")), "DevHub:ScriptsDir must be the DevSecrets folder.")
    .Validate(o => File.Exists(Path.Combine(o.ProjectDir, "manifest.json")), "DevHub:ProjectDir must hold the project's manifest.json (start DevHub with Start-DevHub.ps1).")
    .Validate(o => File.Exists(Path.Combine(o.ValuesDir, "values.dev.json")), "DevHub:ValuesDir must hold values.dev.json.")
    .ValidateOnStart();

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ScriptRunner>();
builder.Services.AddSingleton<StackOperationTracker>();
builder.Services.AddSingleton<ServiceCatalog>();
builder.Services.AddSingleton<StackGate>();
builder.Services.AddSingleton<StackService>();
builder.Services.AddSingleton<IStackProbe>(services => services.GetRequiredService<StackService>());
builder.Services.AddSingleton<DevSecretsFiles>();
builder.Services.AddSingleton<ConfigCatalog>();
builder.Services.AddSingleton<ConfigProblems>();
builder.Services.AddSingleton<ValuesFileWriter>();
builder.Services.AddSingleton<SecretEditor>();
builder.Services.AddSingleton<ScriptCheck>();
builder.Services.AddSingleton<ConfigEditor>();
builder.Services.AddHostedService<StackExpiryService>();
builder.Services.AddSingleton<DevSecretValues>();
builder.Services.AddSingleton<LocalRepoBranches>();
builder.Services.AddSingleton<StackFolders>();
builder.Services.AddSingleton<ImportedSources>();
builder.Services.AddSingleton<SourceGit>();
builder.Services.AddSingleton<SourceImporter>();
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

var app = builder.Build();

// The UI's static files carry no data: they load without the token and ask for it.
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseHubToken();
app.MapGet("/", () => Results.Redirect("/ui/"));
app.MapStackEndpoints();
app.MapSourceEndpoints();
app.MapConfigEndpoints();
app.MapSecretEndpoints();
app.Run();
