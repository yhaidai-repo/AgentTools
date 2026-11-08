namespace PowerLoom.SqlIntegration.Features.LocalSql;

// The hook for the later provisioning feature (user decision 2026-11-06): the host names of the SQL Server containers
// PowerLoom itself started. A Local SQL connection may point at one of them besides the loopback addresses. The feature
// that starts containers registers its own implementation, answering from PowerLoom's record of what it started, never
// from a connection row or anything a person typed. Nothing is provisioned yet (see NoProvisionedSqlHosts).
public interface IProvisionedSqlHosts
{
    bool Contains(string host);
}
