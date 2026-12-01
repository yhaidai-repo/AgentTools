using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public sealed class AdminMailNotificationConfiguration : IEntityTypeConfiguration<AdminMailNotification>
{
    public void Configure(EntityTypeBuilder<AdminMailNotification> e)
    {
        e.ToTable("admin_mail_notification");
        e.HasKey(x => x.Id).HasName("admin_mail_notification_pkey");

        e.Property(x => x.Id).HasColumnName("id");
        e.Property(x => x.Vault).HasColumnName("vault");
        e.Property(x => x.MailboxId).HasColumnName("mailbox_id");
        e.Property(x => x.MessageId).HasColumnName("message_id");
        e.Property(x => x.InternetMessageId).HasColumnName("internet_message_id");
        e.Property(x => x.Sender).HasColumnName("sender");
        e.Property(x => x.Subject).HasColumnName("subject");
        e.Property(x => x.ReceivedAt).HasColumnName("received_at");
        e.Property(x => x.InboxKind).HasColumnName("inbox_kind");
        e.Property(x => x.Seen).HasColumnName("seen");
        e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");

        e.HasIndex(x => new { x.Vault, x.MailboxId, x.MessageId }).IsUnique().HasDatabaseName("admin_mail_notification_vault_mailbox_message_key");
        e.HasIndex(x => new { x.Vault, x.ReceivedAt }).HasFilter("seen = false").HasDatabaseName("admin_mail_notification_unseen_idx");
        e.HasOne<Vault>().WithMany().HasForeignKey(x => x.Vault).OnDelete(DeleteBehavior.Cascade).HasConstraintName("admin_mail_notification_vault_fk");
    }
}
