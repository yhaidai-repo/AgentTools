using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace PowerLoom.Features.Flows;

// Two saves with one name in a vault can both pass the name check; the unique index lets one win and refuses the other.
public static class FlowNameConflicts
{
    private const string UniqueViolation = "23505";
    private const string NameConstraint = "flow_vault_name_key";

    public static bool IsNameTaken(DbUpdateException error)
    {
        return error.InnerException is PostgresException { SqlState: UniqueViolation, ConstraintName: NameConstraint };
    }
}
