using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

// Wolverine owns this table (it creates it for AgentRunSaga); the mapping only reads it.
public sealed class AgentRunSagaRowConfiguration : IEntityTypeConfiguration<AgentRunSagaRow>
{
    public void Configure(EntityTypeBuilder<AgentRunSagaRow> row)
    {
        row.HasNoKey();
        row.ToTable(WolverineTables.AgentRunSagaTable, WolverineTables.Schema, table => table.ExcludeFromMigrations());
        row.Property(x => x.Id).HasColumnName("id");
        row.Property(x => x.LastModified).HasColumnName("last_modified");
    }
}
