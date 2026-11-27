using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public sealed class ReceivedProblemReportFileConfiguration : IEntityTypeConfiguration<ReceivedProblemReportFile>
{
    public void Configure(EntityTypeBuilder<ReceivedProblemReportFile> e)
    {
        e.ToTable("received_problem_report_file");
        e.HasKey(x => x.Id).HasName("received_problem_report_file_pkey");

        e.Property(x => x.Id).HasColumnName("id");
        e.Property(x => x.ReportId).HasColumnName("report_id");
        e.Property(x => x.Name).HasColumnName("name");
        e.Property(x => x.MediaType).HasColumnName("media_type");
        e.Property(x => x.Content).HasColumnName("content");

        e.HasIndex(x => x.ReportId).HasDatabaseName("received_problem_report_file_report_id_idx");
        e.HasOne<ReceivedProblemReport>().WithMany(x => x.Files).HasForeignKey(x => x.ReportId).OnDelete(DeleteBehavior.Cascade).HasConstraintName("received_problem_report_file_report_id_fk");
    }
}
