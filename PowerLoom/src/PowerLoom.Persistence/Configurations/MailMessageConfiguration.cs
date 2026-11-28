using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Persistence.Configurations;

public partial class MailMessageConfiguration : IEntityTypeConfiguration<MailMessage>
{
    public void Configure(EntityTypeBuilder<MailMessage> entity)
    {
        entity.HasKey(e => e.Id).HasName("mail_message_pkey");

        entity.ToTable("mail_message");

        entity.HasIndex(e => new { e.Vault, e.MailboxId, e.MessageId }, "mail_message_vault_mailbox_message_key").IsUnique();

        entity.HasIndex(e => new { e.Vault, e.CreatedAt }, "mail_message_vault_created_idx");

        entity.Property(e => e.Id).HasColumnName("id");
        entity.Property(e => e.Vault).HasColumnName("vault");
        entity.Property(e => e.MailboxId).HasColumnName("mailbox_id");
        entity.Property(e => e.MessageId).HasColumnName("message_id");
        entity.Property(e => e.FetchKey).HasColumnName("fetch_key");
        entity.Property(e => e.SizeBytes).HasColumnName("size_bytes");
        entity.Property(e => e.Subject).HasColumnName("subject");
        entity.Property(e => e.Sender).HasColumnName("sender");
        entity.Property(e => e.ReceivedAt).HasColumnName("received_at");
        entity.Property(e => e.Status).HasColumnName("status");
        entity.Property(e => e.Attempts).HasColumnName("attempts");
        entity.Property(e => e.Error).HasColumnName("error");
        entity.Property(e => e.Eml).HasColumnName("eml");
        entity.Property(e => e.CreatedAt)
            .HasDefaultValueSql("now()")
            .HasColumnName("created_at");
        entity.Property(e => e.ReplyClaimedAt).HasColumnName("reply_claimed_at");
        entity.Property(e => e.ReplySentAt).HasColumnName("reply_sent_at");

        entity.HasOne(d => d.VaultNavigation).WithMany()
            .HasForeignKey(d => d.Vault)
            .OnDelete(DeleteBehavior.ClientSetNull)
            .HasConstraintName("mail_message_vault_vault_name_fk");

        OnConfigurePartial(entity);
    }

    partial void OnConfigurePartial(EntityTypeBuilder<MailMessage> entity);
}
