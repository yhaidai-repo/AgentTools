/** Whether a mail reply went out; `detail` says to whom, or why not. */
export interface SentMailReply {
  ok: boolean;
  detail: string;
}
