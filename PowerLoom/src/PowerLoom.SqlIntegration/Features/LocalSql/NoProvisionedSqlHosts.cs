namespace PowerLoom.SqlIntegration.Features.LocalSql;

// Nothing is provisioned yet: only the loopback addresses are local.
public sealed class NoProvisionedSqlHosts : IProvisionedSqlHosts
{
    public bool Contains(string host) => false;
}
