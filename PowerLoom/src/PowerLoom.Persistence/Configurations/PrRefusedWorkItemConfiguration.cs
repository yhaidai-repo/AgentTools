using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class PrRefusedWorkItemConfiguration : IEntityTypeConfiguration<PrRefusedWorkItem>
{
    public void Configure(EntityTypeBuilder<PrRefusedWorkItem> entity)
    {
        entity.HasKey(e => new { e.PrId, e.WorkItemId }).HasName("pr_refused_work_item_pkey");

        entity.ToTable("pr_refused_work_item");

        entity.Property(e => e.PrId).HasColumnName("pr_id");
        entity.Property(e => e.WorkItemId).HasColumnName("work_item_id");
        entity.Property(e => e.IsAnyMention).HasColumnName("is_any_mention");

        entity.HasOne(d => d.Pr).WithMany()
            .HasForeignKey(d => d.PrId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("pr_refused_work_item_pr_id_pull_request_id_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<PrRefusedWorkItem> entity);
}
