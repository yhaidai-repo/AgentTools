using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class ScheduleSaveConfiguration : IEntityTypeConfiguration<ScheduleSave>
{
    public void Configure(EntityTypeBuilder<ScheduleSave> entity)
    {
        entity.HasKey(e => e.Id).HasName("schedule_save_pkey");

        entity.ToTable("schedule_save");

        entity.HasIndex(e => new { e.Vault, e.SavedAt }, "schedule_save_vault_idx");

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.Vault).HasColumnName("vault");
        entity.Property(e => e.SavedAt).HasColumnName("saved_at");
        entity.Property(e => e.Actor).HasColumnName("actor");
        entity.Property(e => e.RunId).HasColumnName("run_id");
        entity.Property(e => e.Ratios)
            .HasColumnType("jsonb")
            .HasColumnName("ratios");

        entity.HasOne(d => d.VaultNavigation).WithMany()
            .HasForeignKey(d => d.Vault)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("schedule_save_vault_vault_name_fk");

        entity.HasOne(d => d.Run).WithMany()
            .HasForeignKey(d => d.RunId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("schedule_save_run_id_agent_run_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<ScheduleSave> entity);
}
