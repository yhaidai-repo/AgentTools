using DevHub.AppHost.Hosting;
using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Hosting;

public sealed class ResourceMappingTests
{
    private const string Manifest = """
        {
          "project": "demo",
          "defaultEnvironment": "dev",
          "repos": { "shop": "." },
          "external": [ { "name": "dev-orders", "url": "http://localhost:6190", "health": "/health" } ],
          "resources": {
            "api": {
              "type": "dotnet", "repo": "shop", "path": "api/Api.csproj", "port": 6101, "health": { "url": "/health" },
              "dependsOn": ["broker"], "env": { "Mode": "demo" }
            },
            "web": { "type": "node", "repo": "shop", "path": "web", "args": ["start"], "port": 6103 },
            "scripts": { "type": "deno", "repo": "shop", "path": "scripts", "args": ["task", "serve"], "port": 6104 },
            "worker": { "type": "exe", "repo": "shop", "path": "worker.exe", "args": ["--fast"] },
            "broker": {
              "type": "container", "path": "broker:4-management", "port": 5673, "targetPort": 5672,
              "extraPorts": { "management": { "port": 15673, "targetPort": 15672 } },
              "mounts": [ { "source": "{manifestDir}/conf/broker.conf", "target": "/etc/broker.conf" } ],
              "health": { "tcp": 5673 }
            }
          }
        }
        """;

    private static HostedManifest Host() =>
        HostedManifest.Create(Manifest, folder =>
        {
            folder.Write("api/Api.csproj", "<Project />");
            folder.Write("web/package.json", "{}");
            folder.Write("scripts/deno.json", "{}");
            folder.Write("conf/broker.conf", "x");
        });

    [Fact]
    public void AddManifest_AddsOneResourcePerEntryOfTheMatchingKind()
    {
        using var host = Host();

        Assert.IsType<ProjectResource>(host.Resource<ProjectResource>("api"));
        Assert.IsAssignableFrom<ExecutableResource>(host.Resource<ExecutableResource>("web"));
        Assert.Equal("deno", host.Resource<ExecutableResource>("scripts").Command);
        Assert.Equal("worker.exe", host.Resource<ExecutableResource>("worker").Command);
        Assert.Equal("broker", host.Resource<ContainerResource>("broker").Annotations.OfType<ContainerImageAnnotation>().Single().Image);
    }

    [Fact]
    public void AddManifest_SplitsTheImageTag()
    {
        using var host = Host();

        var image = host.Resource<ContainerResource>("broker").Annotations.OfType<ContainerImageAnnotation>().Single();

        Assert.Equal("broker", image.Image);
        Assert.Equal("4-management", image.Tag);
    }

    [Fact]
    public void AddManifest_StartsNothingByItself()
    {
        using var host = Host();

        foreach (var name in new[] { "api", "web", "scripts", "worker", "broker" })
        {
            var resource = host.Builder.Resources.Single(candidate => candidate.Name == name);

            Assert.Single(resource.Annotations.OfType<ExplicitStartupAnnotation>());
        }
    }

    [Fact]
    public void AddManifest_PublishesPortsWithoutTheProxyAndWithTheContainerSide()
    {
        using var host = Host();

        var endpoints = host.Resource<ContainerResource>("broker").Annotations.OfType<EndpointAnnotation>().ToDictionary(endpoint => endpoint.Name);

        Assert.Equal(5673, endpoints["tcp"].Port);
        Assert.Equal(5672, endpoints["tcp"].TargetPort);
        Assert.False(endpoints["tcp"].IsProxied);
        Assert.Equal(15673, endpoints["management"].Port);
        Assert.Equal(15672, endpoints["management"].TargetPort);
    }

    [Fact]
    public void AddManifest_PublishesEveryUrlOfALaunchProfileWithoutTheProxy()
    {
        const string manifest = """
            {
              "project": "demo",
              "repos": { "shop": "." },
              "resources": {
                "web": { "type": "dotnet", "repo": "shop", "path": "web/Web.csproj", "launchProfile": "http" }
              }
            }
            """;
        const string launchSettings = """
            {
              "profiles": {
                "http": { "commandName": "Project", "applicationUrl": "http://localhost:6201;http://localhost:6202" }
              }
            }
            """;

        using var host = HostedManifest.Create(manifest, folder =>
        {
            folder.Write("web/Web.csproj", "<Project />");
            folder.Write("web/Properties/launchSettings.json", launchSettings);
        });

        var endpoints = host.Resource<ProjectResource>("web").Annotations.OfType<EndpointAnnotation>().ToDictionary(endpoint => endpoint.Name);

        Assert.Equal(["http", "http2"], endpoints.Keys.Order());
        Assert.Equal(6201, endpoints["http"].Port);
        Assert.Equal(6202, endpoints["http2"].Port);
        Assert.All(endpoints.Values, endpoint => Assert.False(endpoint.IsProxied));
        Assert.All(endpoints.Values, endpoint => Assert.Equal(endpoint.Port, endpoint.TargetPort));
    }

    [Fact]
    public void AddManifest_MountsTheFilesOfAContainerReadOnly()
    {
        using var host = Host();

        var mount = host.Resource<ContainerResource>("broker").Annotations.OfType<ContainerMountAnnotation>().Single();

        Assert.Equal(Path.Combine(host.Directory, "conf", "broker.conf"), mount.Source);
        Assert.Equal("/etc/broker.conf", mount.Target);
        Assert.True(mount.IsReadOnly);
    }

    [Fact]
    public void AddManifest_MakesAResourceWaitForWhatItDependsOn()
    {
        using var host = Host();

        var wait = host.Resource<ProjectResource>("api").Annotations.OfType<WaitAnnotation>().Single();

        Assert.Equal("broker", wait.Resource.Name);
        Assert.Empty(host.Resource<ExecutableResource>("worker").Annotations.OfType<WaitAnnotation>());
    }

    [Fact]
    public void AddManifest_AttachesAHealthCheckOnlyToResourcesThatNameOne()
    {
        using var host = Host();

        Assert.NotEmpty(host.Resource<ProjectResource>("api").Annotations.OfType<HealthCheckAnnotation>());
        Assert.NotEmpty(host.Resource<ContainerResource>("broker").Annotations.OfType<HealthCheckAnnotation>());
        Assert.Empty(host.Resource<ExecutableResource>("worker").Annotations.OfType<HealthCheckAnnotation>());
    }

    [Fact]
    public void AddManifest_AddsExternalNodesThatAreNeverStarted()
    {
        using var host = Host();

        var node = host.Builder.Resources.Single(resource => resource.Name == "dev-orders");

        Assert.IsType<ExternalNodeResource>(node);
        Assert.Empty(node.Annotations.OfType<ExplicitStartupAnnotation>());
    }

    [Fact]
    public void AddManifest_StillBuildsTheModelWhenOnePathIsMissing()
    {
        const string manifest = """
            {
              "project": "demo",
              "repos": { "gone": "./not-cloned" },
              "resources": {
                "present": { "type": "exe", "path": "run.exe" },
                "missing": { "type": "dotnet", "repo": "gone", "path": "Api/Api.csproj", "launchProfile": "https" }
              }
            }
            """;

        using var host = HostedManifest.Create(manifest);

        var names = host.Builder.Resources.Select(resource => resource.Name).ToList();

        Assert.Contains("present", names);
        Assert.Contains("missing", names);
    }

    [Fact]
    public void AddManifest_AddsASecretParameterPerReferencedValueAndEnvironment()
    {
        const string manifest = """
            {
              "project": "demo",
              "resources": {
                "api": {
                  "type": "exe", "path": "run.exe",
                  "env": { "Key": "@values:api-key", "Url": "@values:local:api-url", "Plain": "x" }
                }
              }
            }
            """;

        using var host = HostedManifest.Create(manifest, environment: "dev");

        var parameters = host.Builder.Resources.OfType<ParameterResource>().ToList();

        Assert.Equal(["value-dev-api-key", "value-local-api-url"], parameters.Select(parameter => parameter.Name).Order());
        Assert.All(parameters, parameter => Assert.True(parameter.Secret));
    }
}
