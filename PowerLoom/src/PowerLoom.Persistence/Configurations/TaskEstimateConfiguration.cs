using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class TaskEstimateConfiguration : IEntityTypeConfiguration<TaskEstimate>
{
    public void Configure(EntityTypeBuilder<TaskEstimate> entity)
    {
        entity.HasKey(e => e.Id).HasName("task_estimate_pkey");

        entity.ToTable("task_estimate", table => table.HasCheckConstraint("task_estimate_complexity_ck", "complexity >= 1 AND complexity <= 5"));

        entity.HasIndex(e => new { e.TaskId, e.CreatedAt }, "task_estimate_task_idx");

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.TaskId).HasColumnName("task_id");
        entity.Property(e => e.RunId).HasColumnName("run_id");
        entity.Property(e => e.Agent).HasColumnName("agent");
        entity.Property(e => e.HumanHours).HasColumnName("human_hours");
        entity.Property(e => e.AgentHours).HasColumnName("agent_hours");
        entity.Property(e => e.UserHours).HasColumnName("user_hours");
        entity.Property(e => e.Stages)
            .HasColumnType("jsonb")
            .HasColumnName("stages");
        entity.Property(e => e.Complexity).HasColumnName("complexity");
        entity.Property(e => e.Confidence).HasColumnName("confidence");
        entity.Property(e => e.Basis).HasColumnName("basis");
        entity.Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()")
            .HasColumnName("created_at");

        entity.HasOne(d => d.Task).WithMany()
            .HasForeignKey(d => d.TaskId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("task_estimate_task_id_local_item_id_fk");

        entity.HasOne(d => d.Run).WithMany()
            .HasForeignKey(d => d.RunId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("task_estimate_run_id_agent_run_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<TaskEstimate> entity);
}
