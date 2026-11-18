// What start_agent and send_to_agent are called with besides the worker or session: the message and whether to wait.
export interface SessionMessageInput {
  message: string;
  wait?: boolean;
}
