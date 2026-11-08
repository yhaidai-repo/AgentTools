using PowerLoom.SqlIntegration.Features.LocalSql;

namespace PowerLoom.Api.Tests.LocalSql;

public sealed class LocalSqlHostCheckTests
{
    private static readonly LocalSqlHostCheck Check = new(new NoProvisionedSqlHosts());

    [Theory]
    [InlineData("Server=localhost;Database=Pos")]
    [InlineData("Server=LOCALHOST,1433;Database=Pos")]
    [InlineData("Server=127.0.0.1;User ID=sa;Password=x")]
    [InlineData("Server=tcp:127.0.0.1,1444;Database=Pos")]
    [InlineData("Data Source=tcp:localhost,1433;Initial Catalog=Pos")]
    [InlineData("Address=localhost")]
    [InlineData("Network Address=127.0.0.1")]
    [InlineData("Server=localhost\\SQLEXPRESS")]
    [InlineData("Server=localhost,1433\\inst")]
    [InlineData("Server=[::1],1433")]
    [InlineData("Server=tcp:[::1],1433")]
    [InlineData("Server=::1")]
    [InlineData("Server=.")]
    [InlineData("Server=(local)")]
    [InlineData("Data Source=.\\SQLEXPRESS")]
    public void The_loopback_hosts_are_local_in_every_spelling_the_driver_reads(string connectionString)
    {
        Assert.Null(Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("Server=10.0.0.5;Database=Pos")]
    [InlineData("Server=tcp:10.0.0.9,1433;Database=Pos")]
    [InlineData("Server=sql01.company.local")]
    [InlineData("Server=db.example.com;Database=Pos")]
    [InlineData("Server=host.docker.internal,1433")]
    [InlineData("Server=localhost.example.com")]
    [InlineData("Server=127.0.0.1:1433")]
    [InlineData("Server=0.0.0.0")]
    [InlineData("Server=[::ffff:10.0.0.1]")]
    [InlineData("Server=10.0.0.1\\localhost")]
    public void Every_other_host_is_refused(string connectionString)
    {
        Assert.Contains("Local SQL changes only this PC's own SQL Server", Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("Server=localhost;Data Source=10.0.0.1")]
    [InlineData("Data Source=10.0.0.1;Server=localhost;Database=Pos")]
    [InlineData("Server=tcp:10.0.0.1,1433;Data Source=localhost;Address=10.0.0.5")]
    [InlineData("Address=localhost;Network Address=127.0.0.1")]
    public void A_string_that_names_its_server_by_two_keys_is_refused_because_drivers_read_it_differently(string connectionString)
    {
        Assert.Contains("Name the server once", Check.ProblemOf(connectionString));
    }

    [Theory]
    [InlineData("")]
    [InlineData("just words")]
    [InlineData("Database=Pos")]
    [InlineData("Server= ;Database=Pos")]
    public void A_string_without_a_server_is_not_a_connection_string(string connectionString)
    {
        Assert.Equal("Not a SQL Server connection string: it needs at least a Server (Data Source).", Check.ProblemOf(connectionString));
    }

    [Fact]
    public void A_named_pipe_is_refused()
    {
        Assert.Contains("Named pipes", Check.ProblemOf("Server=np:\\\\.\\pipe\\sql\\query"));
    }

    [Fact]
    public void A_host_the_provisioning_feature_registered_is_local_in_any_case_and_no_other_is()
    {
        var check = new LocalSqlHostCheck(new ProvisionedHosts("powerloom-sql-1"));

        Assert.Null(check.ProblemOf("Server=PowerLoom-Sql-1,1433"));
        Assert.NotNull(check.ProblemOf("Server=powerloom-sql-2,1433"));
        Assert.NotNull(Check.ProblemOf("Server=powerloom-sql-1,1433"));
    }

    [Fact]
    public void The_refusal_does_not_echo_the_password()
    {
        var problem = Check.ProblemOf("Server=10.0.0.5;User ID=reader;Password=hunter2");

        Assert.DoesNotContain("hunter2", problem);
        Assert.Contains("10.0.0.5", problem);
    }

    private sealed class ProvisionedHosts(params string[] hosts) : IProvisionedSqlHosts
    {
        public bool Contains(string host) => hosts.Contains(host, StringComparer.OrdinalIgnoreCase);
    }
}
