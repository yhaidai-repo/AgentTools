import { ChatAppForm } from "@/app/settings/ChatAppForm";
import { ClaudeTokenForm } from "@/app/settings/ClaudeTokenForm";
import { CodexConnectForm } from "@/app/settings/CodexConnectForm";
import { loadAiProviders, loadChatApps } from "@/lib/aiProviders";

export const dynamic = "force-dynamic";

// One section for the whole PowerLoom, the same on every vault's page (nothing about providers at installation).
export default async function AiProvidersPage() {
  const providers = await loadAiProviders();

  return (
    <>
      <p className="quiet-line">These settings are for the whole PowerLoom, not only this vault.</p>
      <ClaudeTokenForm status={providers?.find((provider) => provider.provider === "anthropic") ?? null} />
      <CodexConnectForm status={providers?.find((provider) => provider.provider === "openai-codex") ?? null} />
      <ChatAppForm apps={await loadChatApps()} />
    </>
  );
}
