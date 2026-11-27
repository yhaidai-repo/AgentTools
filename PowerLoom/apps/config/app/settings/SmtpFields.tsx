import type { MailboxValues } from "@/lib/mailSettings";

// The mailbox's outgoing server (optional): with a host the mailbox can send mail, signing in with the same app password as IMAP.
export function SmtpFields({ mailbox }: { mailbox?: MailboxValues }) {
  return (
    <>
      <label className="field"><span>SMTP host<small>optional; empty = this mailbox can&apos;t send</small></span><input name="smtpHost" defaultValue={mailbox?.smtpHost} placeholder="smtp.example.com" autoComplete="off" /></label>
      <label className="field"><span>SMTP port</span><input name="smtpPort" type="number" min={1} max={65535} defaultValue={mailbox?.smtpPort || 465} /></label>
      <label className="field">
        <span>SMTP security</span>
        <select name="smtpSecurity" defaultValue={mailbox?.smtpSecurity === "starttls" ? "starttls" : "tls"}>
          <option value="tls">TLS (port 465)</option>
          <option value="starttls">STARTTLS (port 587)</option>
        </select>
      </label>
    </>
  );
}
