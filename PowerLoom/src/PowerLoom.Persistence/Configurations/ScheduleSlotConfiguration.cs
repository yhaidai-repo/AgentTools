using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class ScheduleSlotConfiguration : IEntityTypeConfiguration<ScheduleSlot>
{
    public void Configure(EntityTypeBuilder<ScheduleSlot> entity)
    {
        entity.HasKey(e => e.Id).HasName("schedule_slot_pkey");

        entity.ToTable("schedule_slot", table =>
        {
            table.HasCheckConstraint("schedule_slot_item_ck", "(pbi_id is null) <> (task_id is null)");
            table.HasCheckConstraint("schedule_slot_kind_ck", "kind in ('agent', 'user')");
        });

        entity.HasIndex(e => e.Vault, "schedule_slot_vault_idx");

        entity.HasIndex(e => e.PbiId, "schedule_slot_pbi_idx");

        entity.HasIndex(e => e.TaskId, "schedule_slot_task_idx");

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.Vault).HasColumnName("vault");
        entity.Property(e => e.PbiId).HasColumnName("pbi_id");
        entity.Property(e => e.TaskId).HasColumnName("task_id");
        entity.Property(e => e.Stage).HasColumnName("stage");
        entity.Property(e => e.Kind).HasColumnName("kind");
        entity.Property(e => e.StartsAt).HasColumnName("starts_at");
        entity.Property(e => e.EndsAt).HasColumnName("ends_at");
        entity.Property(e => e.BoundStartsAt).HasColumnName("bound_starts_at");
        entity.Property(e => e.BoundEndsAt).HasColumnName("bound_ends_at");
        entity.Property(e => e.Locked)
            .HasDefaultValue(false)
            .HasColumnName("locked");
        entity.Property(e => e.SavedAt).HasColumnName("saved_at");

        entity.HasOne(d => d.VaultNavigation).WithMany()
            .HasForeignKey(d => d.Vault)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("schedule_slot_vault_vault_name_fk");

        entity.HasOne(d => d.Pbi).WithMany()
            .HasForeignKey(d => d.PbiId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("schedule_slot_pbi_id_work_item_ado_id_fk");

        entity.HasOne(d => d.Task).WithMany()
            .HasForeignKey(d => d.TaskId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("schedule_slot_task_id_local_item_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<ScheduleSlot> entity);
}
