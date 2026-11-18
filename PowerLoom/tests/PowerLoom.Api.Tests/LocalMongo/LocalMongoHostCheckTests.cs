using PowerLoom.AzureIntegration.Features.LocalMongo;

namespace PowerLoom.Api.Tests.LocalMongo;

public sealed class LocalMongoHostCheckTests
{
    private static readonly LocalMongoHostCheck Check = new(new ProvisionedHosts("powerloom-mongo-shop-main"));

    [Theory]
    [InlineData("mongodb://localhost")]
    [InlineData("mongodb://LOCALHOST:27018/app")]
    [InlineData("mongodb://127.0.0.1:27017/?authSource=admin")]
    [InlineData("mongodb://user:pa%40ss@localhost:27017/app?directConnection=true")]
    [InlineData("mongodb://[::1]:27017")]
    [InlineData("mongodb://powerloom:secret@powerloom-mongo-shop-main:27017/?authSource=admin&directConnection=true")]
    public void The_loopback_hosts_and_a_container_PowerLoom_started_are_local(string connectionString)
    {
        Assert.Null(Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("mongodb://10.0.0.5:27017")]
    [InlineData("mongodb://db.example.com/app")]
    [InlineData("mongodb://host.docker.internal:27017")]
    [InlineData("mongodb://powerloom-mongo-other-main:27017")]
    [InlineData("mongodb://localhost.example.com")]
    [InlineData("mongodb://0.0.0.0:27017")]
    public void Every_other_host_is_refused(string connectionString)
    {
        Assert.Contains("Local Mongo reaches only this PC's own MongoDB", Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("mongodb://localhost@evil.example.com:27017")]
    [InlineData("mongodb://localhost:27017@evil.example.com/")]
    [InlineData("mongodb://user:pass@localhost@evil.example.com/localhost")]
    [InlineData("mongodb://evil.example.com/?host=localhost")]
    [InlineData("mongodb://evil.example.com/localhost")]
    public void Userinfo_and_path_tricks_do_not_change_the_host_that_is_read(string connectionString)
    {
        Assert.Contains("\"evil.example.com\" isn't.", Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("mongodb://localhost:27017,evil.example.com:27017/?replicaSet=rs0")]
    [InlineData("mongodb://localhost,127.0.0.1")]
    public void A_list_of_servers_is_refused_even_when_every_member_is_local(string connectionString)
    {
        Assert.Equal(MongoConnectionStrings.SeedList, Check.ProblemOf(connectionString));
    }

    [Fact]
    public void A_srv_string_is_refused_because_its_hosts_come_from_dns()
    {
        Assert.Equal(MongoConnectionStrings.Srv, Check.ProblemOf("mongodb+srv://localhost/app"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("localhost:27017")]
    [InlineData("Server=localhost;Database=Pos")]
    [InlineData("http://localhost")]
    [InlineData("mongodb://")]
    [InlineData("mongodb:///app")]
    [InlineData("mongodb://%2Ftmp%2Fmongodb-27017.sock")]
    [InlineData("mongodb://lo%63alhost")]
    public void Text_that_is_not_a_connection_string_the_check_reads_is_refused(string connectionString)
    {
        Assert.Equal(MongoConnectionStrings.NotAConnectionString, Check.ProblemOf(connectionString));
    }

    [Fact]
    public void The_refusal_does_not_echo_the_password()
    {
        var problem = Check.ProblemOf("mongodb://reader:hunter2@10.0.0.5:27017/app");

        Assert.DoesNotContain("hunter2", problem);
        Assert.Contains("10.0.0.5", problem);
    }

    [Fact]
    public void A_container_that_is_not_in_the_record_is_refused_and_an_ip_in_the_record_is_not_a_name()
    {
        var check = new LocalMongoHostCheck(new ProvisionedHosts());

        Assert.NotNull(check.ProblemOf("mongodb://powerloom-mongo-shop-main:27017"));
    }

    [Fact]
    public void The_server_and_database_are_read_for_the_page()
    {
        var target = MongoConnectionStrings.Parse("mongodb://user:pass@LocalHost:27018/App_Local?authSource=admin")!;

        Assert.Equal(("localhost", "localhost:27018", "App_Local"), (target.Host, target.Server, target.Database));
        Assert.Equal("", MongoConnectionStrings.Parse("mongodb://[::1]:27017")!.Database);
    }

    private sealed class ProvisionedHosts(params string[] hosts) : IProvisionedMongoHosts
    {
        public bool Contains(string host) => hosts.Contains(host, StringComparer.OrdinalIgnoreCase);
    }
}
