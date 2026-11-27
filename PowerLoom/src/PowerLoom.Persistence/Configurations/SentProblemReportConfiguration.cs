using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public sealed class SentProblemReportConfiguration : IEntityTypeConfiguration<SentProblemReport>
{
    public void Configure(EntityTypeBuilder<SentProblemReport> e)
    {
        e.ToTable("sent_problem_report");
        e.HasKey(x => x.Id).HasName("sent_problem_report_pkey");

        e.Property(x => x.Id).HasColumnName("id");
        e.Property(x => x.Vault).HasColumnName("vault");
        e.Property(x => x.Actor).HasColumnName("actor");
        e.Property(x => x.Title).HasColumnName("title");
        e.Property(x => x.ReportJson).HasColumnName("report_json").HasColumnType("jsonb");
        e.Property(x => x.MailText).HasColumnName("mail_text");
        e.Property(x => x.Status).HasColumnName("status");
        e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        e.Property(x => x.SentAt).HasColumnName("sent_at");
        e.Property(x => x.Error).HasColumnName("error");

        e.HasIndex(x => new { x.Status, x.SentAt }).HasDatabaseName("sent_problem_report_status_idx");
        e.HasOne<Vault>().WithMany().HasForeignKey(x => x.Vault).OnDelete(DeleteBehavior.Restrict).HasConstraintName("sent_problem_report_vault_fk");
    }
}
