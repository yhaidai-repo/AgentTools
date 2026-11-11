using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class FlowTriggerEventConfiguration : IEntityTypeConfiguration<FlowTriggerEvent>
{
    public void Configure(EntityTypeBuilder<FlowTriggerEvent> entity)
    {
        entity.HasKey(e => e.Id).HasName("flow_trigger_event_pkey");

        entity.ToTable("flow_trigger_event");

        entity.HasIndex(e => new { e.Vault, e.Trigger, e.SubjectKey }, "flow_trigger_event_subject_key").IsUnique();

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.Vault).HasColumnName("vault");
        entity.Property(e => e.Trigger).HasColumnName("trigger");
        entity.Property(e => e.SubjectKey).HasColumnName("subject_key");
        entity.Property(e => e.Payload)
            .HasColumnType("jsonb")
            .HasColumnName("payload");
        entity.Property(e => e.Outcome).HasColumnName("outcome");
        entity.Property(e => e.Detail).HasColumnName("detail");
        entity.Property(e => e.RaisedAt)
            .HasDefaultValueSql("now()")
            .HasColumnName("raised_at");
        entity.Property(e => e.ClaimedAt).HasColumnName("claimed_at");

        entity.HasOne(d => d.VaultNavigation).WithMany()
            .HasForeignKey(d => d.Vault)
            .OnDelete(DeleteBehavior.ClientSetNull)
            .HasConstraintName("flow_trigger_event_vault_vault_name_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<FlowTriggerEvent> entity);
}
