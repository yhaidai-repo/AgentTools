// The hook for the later provisioning feature (user decision 2026-11-06): the host names of the SQL Server containers
// PowerLoom itself started. A Local SQL connection may point at one of them besides the loopback addresses. Nothing is
// provisioned yet, so the list is empty; the feature that starts containers returns their hosts here, from PowerLoom's
// own record of them, never from a connection row or anything a person or an agent typed.
export function provisionedSqlHosts(): readonly string[] {
  return [];
}
