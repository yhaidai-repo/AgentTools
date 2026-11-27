using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public sealed class SentProblemReportFileConfiguration : IEntityTypeConfiguration<SentProblemReportFile>
{
    public void Configure(EntityTypeBuilder<SentProblemReportFile> e)
    {
        e.ToTable("sent_problem_report_file");
        e.HasKey(x => x.Id).HasName("sent_problem_report_file_pkey");

        e.Property(x => x.Id).HasColumnName("id");
        e.Property(x => x.ReportId).HasColumnName("report_id");
        e.Property(x => x.Name).HasColumnName("name");
        e.Property(x => x.MediaType).HasColumnName("media_type");
        e.Property(x => x.Content).HasColumnName("content");

        e.HasOne<SentProblemReport>().WithMany(x => x.Files).HasForeignKey(x => x.ReportId).OnDelete(DeleteBehavior.Cascade).HasConstraintName("sent_problem_report_file_report_id_fk");
    }
}
