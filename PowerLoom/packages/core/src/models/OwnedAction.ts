/** An owned grant (an agent-specific output tool): its key and label as the Config page names it, and the agent it
 *  belongs to, by id and by name. */
export interface OwnedAction {
  key: string;
  label: string;
  owner: string;
  ownerName: string;
}
