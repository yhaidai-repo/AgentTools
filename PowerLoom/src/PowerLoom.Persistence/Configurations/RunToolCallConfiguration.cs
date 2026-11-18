using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class RunToolCallConfiguration : IEntityTypeConfiguration<RunToolCall>
{
    public void Configure(EntityTypeBuilder<RunToolCall> entity)
    {
        entity.HasKey(e => e.Id).HasName("run_tool_call_pkey");

        entity.ToTable("run_tool_call");

        // Failures per tool over a period: only the failed calls are in this index.
        entity.HasIndex(e => new { e.Tool, e.CalledAt }, "run_tool_call_failed_tool_called_idx").HasFilter("NOT ok");
        entity.HasIndex(e => new { e.Vault, e.CalledAt }, "run_tool_call_vault_called_idx");
        entity.HasIndex(e => e.RunId, "run_tool_call_run_idx");

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.Vault).HasColumnName("vault");
        entity.Property(e => e.AgentId).HasColumnName("agent_id");
        entity.Property(e => e.RunId).HasColumnName("run_id");
        entity.Property(e => e.Tool).HasColumnName("tool");
        entity.Property(e => e.Ok).HasColumnName("ok");
        entity.Property(e => e.DurationMs).HasColumnName("duration_ms");
        entity.Property(e => e.Error).HasColumnName("error");
        entity.Property(e => e.CalledAt).HasColumnName("called_at");

        entity.HasOne(d => d.VaultNavigation).WithMany()
            .HasForeignKey(d => d.Vault)
            .OnDelete(DeleteBehavior.ClientSetNull)
            .HasConstraintName("run_tool_call_vault_vault_name_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<RunToolCall> entity);
}
