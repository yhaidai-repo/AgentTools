using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hosting;

internal sealed record StartStep(StartStepKind Kind, HookReference? Hook = null);
