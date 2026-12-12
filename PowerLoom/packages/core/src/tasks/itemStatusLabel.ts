/** An item's status as a person reads it: a dismissed one is rejected (the stored status stays dismissed). */
export function itemStatusLabel(item: { status: string }): string {
  return item.status === "dismissed" ? "rejected" : item.status;
}

/** What an agent reads about an item a person rejected: it goes on without the answer and never asks again. */
export const REJECTED_BY_USER = "rejected by the user: go on without this answer and don't ask it again, also not reworded";
