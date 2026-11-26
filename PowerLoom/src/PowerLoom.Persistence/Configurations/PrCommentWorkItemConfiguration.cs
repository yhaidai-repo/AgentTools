using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class PrCommentWorkItemConfiguration : IEntityTypeConfiguration<PrCommentWorkItem>
{
    public void Configure(EntityTypeBuilder<PrCommentWorkItem> entity)
    {
        entity.HasKey(e => new { e.PrId, e.ThreadId, e.CommentId, e.WorkItemId }).HasName("pr_comment_work_item_pkey");

        entity.ToTable("pr_comment_work_item");

        entity.HasIndex(e => e.WorkItemId, "pr_comment_work_item_item_idx");

        entity.HasIndex(e => e.PbiId, "pr_comment_work_item_pbi_idx");

        entity.Property(e => e.PrId).HasColumnName("pr_id");
        entity.Property(e => e.ThreadId).HasColumnName("thread_id");
        entity.Property(e => e.CommentId).HasColumnName("comment_id");
        entity.Property(e => e.WorkItemId).HasColumnName("work_item_id");
        entity.Property(e => e.PbiId).HasColumnName("pbi_id");
        entity.Property(e => e.GivesParent).HasColumnName("gives_parent");
        entity.Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()")
            .HasColumnName("created_at");

        // A deleted pull request or work item takes its links with it: they say nothing on their own.
        entity.HasOne(d => d.Pr).WithMany()
            .HasForeignKey(d => d.PrId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("pr_comment_work_item_pr_id_pull_request_id_fk");

        entity.HasOne(d => d.WorkItem).WithMany()
            .HasForeignKey(d => d.WorkItemId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("pr_comment_work_item_work_item_id_work_item_ado_id_fk");

        entity.HasOne(d => d.Pbi).WithMany()
            .HasForeignKey(d => d.PbiId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("pr_comment_work_item_pbi_id_work_item_ado_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<PrCommentWorkItem> entity);
}
