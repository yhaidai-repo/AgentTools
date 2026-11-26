using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class FixTaskWorkItemConfiguration : IEntityTypeConfiguration<FixTaskWorkItem>
{
    public void Configure(EntityTypeBuilder<FixTaskWorkItem> entity)
    {
        entity.HasKey(e => new { e.TaskId, e.WorkItemId }).HasName("fix_task_work_item_pkey");

        entity.ToTable("fix_task_work_item");

        entity.HasIndex(e => e.WorkItemId, "fix_task_work_item_item_idx");

        entity.Property(e => e.TaskId).HasColumnName("task_id");
        entity.Property(e => e.WorkItemId).HasColumnName("work_item_id");

        entity.HasOne(d => d.Task).WithMany()
            .HasForeignKey(d => d.TaskId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fix_task_work_item_task_id_local_item_id_fk");

        entity.HasOne(d => d.WorkItem).WithMany()
            .HasForeignKey(d => d.WorkItemId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fix_task_work_item_work_item_id_work_item_ado_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<FixTaskWorkItem> entity);
}
