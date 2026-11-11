using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Persistence.Configurations;

public partial class BugConfiguration : IEntityTypeConfiguration<Bug>
{
    public void Configure(EntityTypeBuilder<Bug> entity)
    {
        entity.HasKey(e => e.WorkItemId).HasName("bug_pkey");

        entity.ToTable("bug");

        entity.HasIndex(e => e.PbiId, "bug_pbi_idx");

        entity.HasIndex(e => e.ReportedTaskId, "bug_reported_task_idx");

        entity.HasIndex(e => e.ReportedRunId, "bug_reported_run_idx");

        entity.HasIndex(e => e.PrId, "bug_pr_idx");

        entity.Property(e => e.WorkItemId)
            .ValueGeneratedNever()
            .HasColumnName("work_item_id");
        entity.Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()")
            .HasColumnName("created_at");
        entity.Property(e => e.PbiId).HasColumnName("pbi_id");
        entity.Property(e => e.ReportedBy).HasColumnName("reported_by");

        entity.HasOne(d => d.Pbi).WithMany(p => p.BugPbis)
            .HasForeignKey(d => d.PbiId)
            .OnDelete(DeleteBehavior.ClientSetNull)
            .HasConstraintName("bug_pbi_id_work_item_ado_id_fk");

        entity.HasOne(d => d.WorkItem).WithOne(p => p.BugWorkItem)
            .HasForeignKey<Bug>(d => d.WorkItemId)
            .OnDelete(DeleteBehavior.ClientSetNull)
            .HasConstraintName("bug_work_item_id_work_item_ado_id_fk");

        entity.Property(e => e.FoundIn).HasColumnName("found_in");
        entity.Property(e => e.Source).HasColumnName("source");
        entity.Property(e => e.Appearance)
            .HasDefaultValue(1)
            .HasColumnName("appearance");
        entity.Property(e => e.HandledKind).HasColumnName("handled_kind");
        entity.Property(e => e.HandledAppearance).HasColumnName("handled_appearance");
        entity.Property(e => e.HandledBatch).HasColumnName("handled_batch");
        entity.Property(e => e.HandledExecutionId).HasColumnName("handled_execution_id");
        entity.Property(e => e.HandledAt).HasColumnName("handled_at");

        entity.Property(e => e.ReportedTaskId).HasColumnName("reported_task_id");
        entity.Property(e => e.ReportedRunId).HasColumnName("reported_run_id");
        entity.Property(e => e.PrId).HasColumnName("pr_id");

        entity.HasOne<LocalItem>().WithMany()
            .HasForeignKey(d => d.ReportedTaskId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("bug_reported_task_id_local_item_id_fk");

        entity.HasOne<AgentRun>().WithMany()
            .HasForeignKey(d => d.ReportedRunId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("bug_reported_run_id_agent_run_id_fk");

        entity.HasOne<PullRequest>().WithMany()
            .HasForeignKey(d => d.PrId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("bug_pr_id_pull_request_id_fk");

        entity.HasOne(d => d.HandledExecution).WithMany()
            .HasForeignKey(d => d.HandledExecutionId)
            .OnDelete(DeleteBehavior.SetNull)
            .HasConstraintName("bug_handled_execution_id_flow_execution_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<Bug> entity);
}
