import type { GoogleDriveSaveBody } from "@/models/GoogleDriveSaveBody";
import { field, isEnabled } from "./formFields";

/** The Drive save's body from either of its forms: the head's switch, or the client's fields. */
export function googleDriveSaveBody(form: FormData): GoogleDriveSaveBody {
  return { enabled: isEnabled(form), clientId: field(form, "clientId") || null, clientSecret: field(form, "clientSecret") || null };
}
