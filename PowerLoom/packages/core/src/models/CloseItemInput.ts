import type { CloseItemRequest } from "./CloseItemRequest";

// What a caller of item.close sends: the close request plus, for an item with an answer form, its comment (the form's
// optional free text); the command passes the comment on as the request's resolution.
export interface CloseItemInput extends CloseItemRequest {
  comment: string | null;
}
