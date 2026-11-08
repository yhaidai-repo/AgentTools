"use client";

import type { ChatTarget } from "@powerloom/core";
import { ChatOutcome, useOpenChat } from "@powerloom/ui";
import { openChatAction } from "@/app/chat/actions";
import { ChatMenu } from "./ChatMenu";
import { Dropdown } from "./Dropdown";

// "Continue with <agent>" (or "Configure with <agent>"): the button opens a new chat in the configured agent app; for
// a PBI or item the arrow beside it also offers an existing chat. Disabled with the reason while no chat can open.
export function ContinueButton({ target, label, problem, verb }: { target: ChatTarget; label: string; problem: string | null; verb: string }) {
  const launch = useOpenChat(openChatAction);
  const { open, isPending } = launch;
  const canPick = target.kind !== "vault" && target.kind !== "import" && problem === null;

  const main = <button type="button" onClick={() => { launch.reset(); void open(target); }} disabled={isPending || problem !== null} title={problem ?? undefined}>{isPending ? "Opening…" : `${verb} with ${label}`}</button>;

  return (
    <span className="actions">
      {canPick ? (
        <span className="split-button">
          {main}
          <Dropdown label="More ways to continue" align="right" trigger={null}>
            {(close) => <ChatMenu target={target} launch={launch} close={close} />}
          </Dropdown>
        </span>
      ) : main}
      <ChatOutcome launch={launch} problem={problem} />
    </span>
  );
}
