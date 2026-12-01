import type { AdminMailNotice } from "./AdminMailNotice";

// The API's GET /api/notifications: a vault's unseen mails from the admin address, the newest first and capped, and how many there are in all.
export interface AdminMailNotices {
  items: AdminMailNotice[];
  total: number;
}
