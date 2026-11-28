using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public sealed class ReceivedProblemReportConfiguration : IEntityTypeConfiguration<ReceivedProblemReport>
{
    public void Configure(EntityTypeBuilder<ReceivedProblemReport> e)
    {
        e.ToTable("received_problem_report");
        e.HasKey(x => x.Id).HasName("received_problem_report_pkey");

        e.Property(x => x.Id).HasColumnName("id");
        e.Property(x => x.MessageId).HasColumnName("message_id");
        e.Property(x => x.Sender).HasColumnName("sender");
        e.Property(x => x.Subject).HasColumnName("subject");
        e.Property(x => x.ReceivedAt).HasColumnName("received_at");
        e.Property(x => x.Status).HasColumnName("status");
        e.Property(x => x.Reason).HasColumnName("reason");
        e.Property(x => x.ReportJson).HasColumnName("report_json").HasColumnType("jsonb");
        e.Property(x => x.TaskId).HasColumnName("task_id");
        e.Property(x => x.Proposal).HasColumnName("proposal").HasColumnType("jsonb");
        e.Property(x => x.ReplyText).HasColumnName("reply_text");
        e.Property(x => x.RecordRef).HasColumnName("record_ref");
        e.Property(x => x.RepliedAt).HasColumnName("replied_at");
        e.Property(x => x.ApprovingAt).HasColumnName("approving_at");
        e.Property(x => x.ReplySendingAt).HasColumnName("reply_sending_at");
        e.Property(x => x.DismissedAt).HasColumnName("dismissed_at");
        e.Property(x => x.ReplySkippedAt).HasColumnName("reply_skipped_at");
        e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");

        e.HasIndex(x => x.MessageId).IsUnique().HasDatabaseName("received_problem_report_message_id_key");
        e.HasIndex(x => new { x.Sender, x.CreatedAt }).HasFilter("report_json is not null").HasDatabaseName("received_problem_report_sender_created_at_idx");
        e.HasIndex(x => x.Status).HasDatabaseName("received_problem_report_status_idx");
    }
}
