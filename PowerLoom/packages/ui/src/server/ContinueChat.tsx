import { ContinueButton } from "../components/ContinueButton";
import type { ContinueChatProps } from "../models/ContinueChatProps";

// The button with its label and, when no chat can open, the reason. Shared by Management and Flow (user decision
// 2026-11-09): each app hands its launcher read and its chat actions.
export async function ContinueChat({ target, verb = "Continue", loadLauncher, openChat, listChats }: ContinueChatProps) {
  const launcher = await loadLauncher();

  return <ContinueButton target={target} label={launcher.label} problem={launcher.problem} verb={verb} openChat={openChat} listChats={listChats} />;
}
