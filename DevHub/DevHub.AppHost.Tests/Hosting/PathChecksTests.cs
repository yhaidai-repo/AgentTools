using DevHub.AppHost.Hosting;
using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Hosting;

// One path that does not exist (an uncloned repo, a stale project file) must stop only that resource, with a message.
public sealed class PathChecksTests
{
    private const string Manifest = """
        {
          "project": "demo",
          "repos": { "shop": "./shop", "gone": "./not-cloned" },
          "resources": {
            "present": { "type": "exe", "repo": "shop", "path": "bin/run.cmd" },
            "missing": { "type": "exe", "repo": "gone", "path": "bin/run.cmd" },
            "broker": { "type": "container", "path": "broker:4", "mounts": [ { "source": "conf/absent.conf", "target": "/etc/a.conf" } ] }
          }
        }
        """;

    private static ResourceContext ContextOf(HostedManifest host, string name)
    {
        var hostContext = new HostContext(host.Builder, host.Loaded, new(new(host.Directory), "local"), ResourceConfigs.None, new(), new(), "C:/tools", "C:/values");

        return new ResourceContext(hostContext, name, host.Loaded.Manifest.Resources[name]);
    }

    private static HostedManifest Host(string manifest = Manifest) =>
        HostedManifest.Create(manifest, folder => folder.Write("shop/bin/run.cmd", "echo"));

    [Fact]
    public void Verify_AcceptsAResourceWhoseFilesExist()
    {
        using var host = Host(Manifest.Replace("conf/absent.conf", "shop/bin/run.cmd"));

        PathChecks.Verify(ContextOf(host, "present"));
        PathChecks.Verify(ContextOf(host, "broker"));
    }

    [Fact]
    public void Verify_NamesTheResourceAndThePathThatIsMissing()
    {
        using var host = Host();

        var exception = Assert.Throws<FileNotFoundException>(() => PathChecks.Verify(ContextOf(host, "missing")));

        Assert.Contains("Resource 'missing'", exception.Message);
        Assert.Contains("not-cloned", exception.Message);
        Assert.Contains("'repos'", exception.Message);
    }

    [Fact]
    public void Verify_RefusesAMountThatIsMissing()
    {
        using var host = Host();

        var exception = Assert.Throws<FileNotFoundException>(() => PathChecks.Verify(ContextOf(host, "broker")));

        Assert.Contains("'mounts'", exception.Message);
    }
}
